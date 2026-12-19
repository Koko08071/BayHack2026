package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"github.com/gorilla/websocket"
	qr "github.com/skip2/go-qrcode"
	"hash/crc32"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed mobile.html
var mobile []byte

//go:embed console.html
var console []byte

//go:embed dashboard.html
var dashboard []byte

//go:embed assembly.js
var assembly []byte

//go:embed steps.json
var data []byte

type frame map[string][]int
type sample struct {
	State  map[string]any
	Lights frame
}
type report struct {
	Revision int64
	Board    string
	Channel  string
}
type peer struct {
	*websocket.Conn
	report
}
type server struct {
	isPlane        bool
	checkpoint     string
	resumeUntil    time.Time
	lastCheckpoint string
	selectionKey   string
	saved          map[string]savedProgress
	sync.Mutex
	templates  map[string]sample
	phones     map[*peer]bool
	lamps      int
	step       int
	status     string
	beforeHold string
	locations  inventory
	standby    bool
	queue      *itemQueue
	cam        cameraSession
	instance   string
	vision     visionSession
	visionDir  string
	rev        int64
	snap       map[string]any
	goal, seen frame
	seenAt     string
	count      int
	panel      panelState
	wake       chan struct{}
}

func newServer() *server {
	s := &server{selectionKey: newSelectionKey(), wake: make(chan struct{}, 1), phones: make(map[*peer]bool), rev: time.Now().UnixMilli()}
	if err := json.Unmarshal(data, &s.templates); err != nil {
		panic(err)
	}
	exe, _ := os.Executable()
	s.visionDir = filepath.Dir(exe)
	s.instance = strconv.FormatInt(time.Now().UnixNano(), 10)
	s.locations = inventory{}
	s.standby = true
	s.publish(1, "ready")
	return s
}
func (s *server) change(action string) bool {
	n, status := s.step, s.status
	// Older consoles used the same button for correction and resume.
	if action == "ready" {
		if status == "waiting" {
			action = "resume"
		} else {
			action = "corrected"
		}
	}
	if num, err := strconv.Atoi(action); err == nil && num >= 1 && num < s.end() {
		s.standby = false
		s.publish(num, "ready")
		return true
	}
	switch action {

	case "prev":
		if n < 2 {
			return false
		}
		n--
		status = "ready"
	case "clear":
		if status != "incorrect" {
			return false
		}
		status = "ready"
	case "corrected":
		// A successful check completes exactly one previously incorrect step.
		if status != "incorrect" {
			return false
		}
		fallthrough
	case "next":
		if n >= s.end() || status == "waiting" {
			return false
		}
		n++
		status = "correct"
	case "incorrect", "waiting":
		if n == 0 || n == s.end() || status == "waiting" {
			return false
		}
		if action == "waiting" {
			s.beforeHold = status
		}
		status = action
	case "resume":
		if status != "waiting" {
			return false
		}
		status = s.beforeHold
	case "finish":
		n = s.end()
		status = "correct"
	case "reset":
		s.queue = nil
		s.locations = inventory{}
		n = 0
		status = "reset"
	default:
		return false
	}
	if n == 0 && status != "reset" {
		return false
	}
	s.standby = n == 0 || (s.step == 0 && action == "next")
	s.publish(n, status)
	return true
}
func (s *server) publish(n int, status string) {
	oldGoal := s.goal
	oldStatus := s.status
	s.rev++
	s.step = n
	s.status = status
	s.snap = map[string]any{}
	if n == 0 {
		s.snap["type"] = "reset"
	} else if !s.isPlane {
		for k, v := range s.templates[strconv.Itoa(n)+"-"+status].State {
			s.snap[k] = v
		}
	}
	if s.isPlane {
		s.planeState(n, status)
	}
	goal, hint := s.illumination()
	s.goal = goal
	if s.queue != nil {
		s.snap["queue"] = s.queue
		s.snap["completedThrough"] = max(0, n-1)
		if cue := s.queue.cue(n); cue != nil {
			s.snap["cue"] = cue
		}
		if status == "incorrect" {
			s.snap["error"] = map[string]string{"code": "WRONG_PART", "message": s.queue.Message}
		}
	}
	// Step 1 is preselected before intake. Only the queue can start the
	// real animation, even when the last intake frame still shows nine items.
	if s.queue != nil || s.vision.Mode != "" || n > 1 {
		s.standby = false
	}
	s.snap["showAssembly"] = n == s.end() || n > 0 && !s.standby && (s.queue == nil || s.queue.Phase != "load")
	s.snap["lights"] = goal
	s.snap["hint"] = hint
	if s.panel.Active && !s.panel.Stopping {
		if status == "waiting" {
			s.panel.Message = "识别暂停，保持灯光"
		} else if oldStatus == "waiting" || !reflect.DeepEqual(s.goal, oldGoal) {
			s.panel.Confirmed = false
			s.panel.Message = "等待灯板回读"
			s.signalPanel()
		}
	}
	s.snap["revision"] = s.rev
	s.snap["sessionId"] = s.instance
	s.saveProgress()
	for p, synced := range s.phones {
		if synced {
			p.send(s.snap)
		}
	}
}

func (p *peer) send(v any) {
	p.SetWriteDeadline(time.Now().Add(time.Second))
	if p.WriteJSON(v) != nil {
		p.Close()
	}
}

var upgrader = websocket.Upgrader{HandshakeTimeout: 4 * time.Second}

func (s *server) phone(w http.ResponseWriter, r *http.Request) {
	c, e := upgrader.Upgrade(w, r, nil)
	if e != nil {
		return
	}
	p := &peer{Conn: c}
	defer c.Close()
	defer func() { s.Lock(); delete(s.phones, p); s.Unlock() }()
	c.SetReadLimit(4096)
	for {
		c.SetReadDeadline(time.Now().Add(24 * time.Second))
		var msg struct {
			Type            string
			ModelId         string
			ProtocolVersion int
			report
		}
		if c.ReadJSON(&msg) != nil {
			return
		}
		s.Lock()
		switch msg.Type {
		case "handshake":
			if modelID(msg.ModelId) != "" && msg.ProtocolVersion == 2 {
				s.phones[p] = false
			}
		case "sync_request":
			if _, ok := s.phones[p]; ok {
				s.phones[p] = true
				p.send(s.snap)
			}
		case "heartbeat":
			p.send(map[string]string{"type": "heartbeat"})
		case "rehearsal_status":
			if s.phones[p] {
				p.report = msg.report
			}
		}
		s.Unlock()
	}
}
func valid(f frame) bool {
	if len(f) != 4 {
		return false
	}
	for i := 1; i <= 4; i++ {
		rgb := f[strconv.Itoa(i)]
		if len(rgb) != 3 {
			return false
		}
		for _, x := range rgb {
			if x < 0 || x > 255 {
				return false
			}
		}
	}
	return true
}
func (s *server) lamp(w http.ResponseWriter, r *http.Request) {
	c, e := upgrader.Upgrade(w, r, nil)
	if e != nil {
		return
	}
	defer c.Close()
	c.SetReadLimit(1024)
	s.Lock()
	if s.lamps == 0 {
		s.seen = nil
		s.seenAt = ""
	}
	s.lamps++
	s.Unlock()
	defer func() { s.Lock(); s.lamps--; s.Unlock() }()
	for {
		t, b, e := c.ReadMessage()
		if e != nil {
			return
		}
		var f frame
		if t != websocket.TextMessage || json.Unmarshal(b, &f) != nil || !valid(f) {
			continue
		}
		s.Lock()
		s.seen = f
		s.seenAt = time.Now().Format("15:04:05")
		s.count++
		s.Unlock()
	}
}
func addresses() []string {
	var ips []string
	list, _ := net.Interfaces()
	for _, iface := range list {
		if iface.Flags&net.FlagUp == 0 {
			continue
		}
		aa, _ := iface.Addrs()
		for _, a := range aa {
			ip, _, _ := net.ParseCIDR(a.String())
			if ip.To4() != nil && ip.IsPrivate() {
				ips = append(ips, ip.String())
			}
		}
	}
	sort.SliceStable(ips, func(i, j int) bool { return ips[i][:3] == "192" && ips[j][:3] != "192" })
	return append(ips, "127.0.0.1")
}

// A browser that survives a deployment should not keep the previous detector.
var uiBuild = crc32.ChecksumIEEE(dashboard) ^ crc32.ChecksumIEEE(sensorCode) ^ crc32.ChecksumIEEE(completionCode)

func (s *server) serve(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(host)
	if !ip.IsLoopback() && !ip.IsPrivate() {
		http.Error(w, "LAN only", 403)
		return
	}
	if planeAsset(w, r) {
		return
	}
	if r.URL.Path == "/api/model" {
		s.selection(w, r, ip)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/display/") {
		id := modelID(strings.TrimPrefix(r.URL.Path, "/display/"))
		if id == "" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if id == "plane" {
			w.Write(planeHTML)
		} else {
			w.Write(mobile)
		}
		return
	}
	switch r.URL.Path {
	case "/light-status":
		s.Lock()
		p := struct {
			panelState
			Revision int64
		}{s.panel, s.rev}
		s.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(p)
		return
	case "/ws":
		s.phone(w, r)
		return
	case "/models/Assembly.glb":
		serveAssembly(w, r)
		return
	case "/holo":
		axis := "y"
		if r.URL.Query().Get("flip") == "x" {
			axis = "x"
		}
		http.Redirect(w, r, "/display?clean=1&relay=1&holo="+axis, http.StatusFound)
		return
	case "/sim-lights":
		s.lamp(w, r)
		return
	case "/display", "/debug", "/calibration":
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(mobile)
		return
	case "/favicon.ico":
		w.WriteHeader(204)
		return
	}
	name, _, _ := net.SplitHostPort(r.Host)
	if !ip.IsLoopback() || (name != "127.0.0.1" && name != "localhost") {
		if r.URL.Path == "/" {
			http.Redirect(w, r, "/display", 302)
			return
		}
		http.Error(w, "PC only", 403)
		return
	}
	switch r.URL.Path {
	case "/":
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(dashboard)
	case "/api/model-key":
		if r.Method != "GET" || r.Header.Get("X-Matter") != "1" {
			http.Error(w, "denied", 403)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte(s.selectionKey))
	case "/assembly.js":
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write(assembly)
	case "/console":
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(console)
	case "/qr":
		v := r.URL.Query().Get("v")
		if len(v) > 600 {
			http.Error(w, "too long", 400)
			return
		}
		b, e := qr.Encode(v, qr.Medium, 420)
		if e != nil {
			http.Error(w, "QR error", 400)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Write(b)
	case "/ips":
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(addresses())
	case "/camera", "/observe", "/locations":
		s.localCamera(w, r)
	case "/sensor.js":
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write([]byte("const shellSeamModel="))
		w.Write(seamModel)
		w.Write([]byte(";\n"))
		w.Write(seamCode)
		w.Write([]byte("\n"))
		w.Write(completionCode)
		w.Write([]byte("\n"))
		w.Write(sensorCode)
	case "/state", "/action", "/panel", "/vision", "/queue":
		s.Lock()
		defer s.Unlock()
		if r.URL.Path != "/state" {
			if r.Method != "POST" || r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-Matter") != "1" {
				http.Error(w, "denied", 403)
				return
			}
			action := r.URL.Query().Get("do")
			if r.URL.Path == "/queue" {
				if action == "restart" {
					query := r.URL.Query()
					if query.Get("session") != s.instance || query.Get("epoch") != strconv.FormatInt(s.cam.Epoch, 10) || !s.restartIntake() {
						http.Error(w, "组装进度已变化，请核对后重新分框", 409)
						return
					}
				} else if action == "remove" {
					query := r.URL.Query()
					idx, ei := strconv.Atoi(query.Get("index"))
					box, eb := strconv.Atoi(query.Get("box"))
					rev, er := strconv.ParseInt(query.Get("rev"), 10, 64)
					if ei != nil || eb != nil || er != nil || rev != s.rev || !s.removeItem(idx, box, query.Get("kind")) {
						http.Error(w, "零件状态已变化，请核对后重试", 409)
						return
					}
				} else if s.vision.Mode != "camera" || !s.queueCommand(action) {
					http.Error(w, "当前状态不允许切换", 409)
					return
				}
			} else if r.URL.Path == "/vision" {
				if s.isPlane {
					http.Error(w, "飞机请使用实时相机", 409)
					return
				}
				if err := s.visionAction(action); err != nil {
					http.Error(w, err.Error(), 400)
					return
				}
			} else if r.URL.Path == "/panel" {
				if err := s.panelAction(r.URL.Query().Get("do"), r.URL.Query().Get("address")); err != nil {
					http.Error(w, err.Error(), 400)
					return
				}
			} else if s.vision.Mode == "camera" && action != "reset" && action != "finish" {
				if s.queue != nil {
					http.Error(w, "请先完成当前队列动作", 409)
					return
				}
				if r.URL.Query().Get("from") != strconv.Itoa(s.step) || r.URL.Query().Get("epoch") != strconv.FormatInt(s.cam.Epoch, 10) {
					http.Error(w, "动作已改变", 409)
					return
				}
				if !s.change(action) {
					http.Error(w, "无效操作", 400)
					return
				}
				s.cam.Epoch++
				s.cam.Last = time.Now()
				if s.step == s.end() {
					s.stopVision("人工完成，结束接收")
				}
			} else if s.vision.Mode != "" && action != "reset" && action != "finish" {
				http.Error(w, "请先停止视觉输入", 409)
				return
			} else if !s.change(action) {
				http.Error(w, "invalid", 400)
				return
			} else if s.vision.Mode != "" {
				s.stopVision("手动结束，已停止接收")
			}
		}
		clients := []report{}
		for p, ok := range s.phones {
			if ok {
				clients = append(clients, p.report)
			}
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"resumeCamera": time.Now().Before(s.resumeUntil) && s.vision.Mode == "", "uiBuild": uiBuild, "locations": s.locations, "epoch": s.cam.Epoch, "vision": s.vision.visionStatus, "panel": s.panel, "clients": clients, "step": s.step, "status": s.status, "state": s.snap, "target": s.goal, "observed": s.seen, "lamps": s.lamps, "at": s.seenAt, "count": s.count})
	default:
		http.NotFound(w, r)
	}
}
func main() {
	var ln net.Listener
	for port := 8000; port < 8010; port++ {
		var err error
		ln, err = net.Listen("tcp4", fmt.Sprintf("0.0.0.0:%d", port))
		if err == nil {
			break
		}
	}
	if ln == nil {
		fmt.Println("Ports 8000-8009 are busy. Press Enter to quit.")
		fmt.Scanln()
		return
	}
	s := newServer()
	// A second copy on another port must never overwrite the primary queue.
	if ln.Addr().(*net.TCPAddr).Port == 8000 {
		s.checkpoint = filepath.Join(s.visionDir, "assembly-progress.local")
	}
	if saved := os.Getenv("MATTER_RESUME_QUEUE"); saved != "" {
		if err := s.restoreQueue([]byte(saved)); err != nil {
			log.Fatal(err)
		}
		if os.Getenv("MATTER_RESTART_CAMERA") == "1" && s.queue != nil && s.step < s.end() {
			s.resumeUntil = time.Now().Add(75 * time.Second)
		}
	} else if s.checkpoint != "" {
		if err := s.loadProgress(); err != nil {
			log.Print("Cannot restore progress: ", err)
		}
	}
	client := &http.Client{Timeout: 3500 * time.Millisecond, Transport: &http.Transport{DisableKeepAlives: true}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	go s.runPanel(client, nil)
	go s.cameraWatch()
	if port := ln.Addr().(*net.TCPAddr).Port; port == 8000 {
		go s.usbDisplay()
	}
	port := ln.Addr().(*net.TCPAddr).Port
	admin := fmt.Sprintf("http://127.0.0.1:%d/", port)
	fmt.Println("Matter 19507D | 8 actions | Vision\nPC console:", admin)
	for _, ip := range addresses() {
		if ip != "127.0.0.1" {
			fmt.Printf("Phone: http://%s:%d/display/19507D\n", ip, port)
			fmt.Printf("45 degree reflector: http://%s:%d/holo\n", ip, port)
		}
	}
	fmt.Println("Keep this window open. Press Ctrl+C to stop.")
	if runtime.GOOS == "windows" && len(os.Args) == 1 && os.Getenv("MATTER_RESUME_QUEUE") == "" {
		_ = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", admin).Start()
	}
	srv := http.Server{Handler: http.HandlerFunc(s.serve), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 45 * time.Second}
	log.Fatal(srv.Serve(ln))
}
