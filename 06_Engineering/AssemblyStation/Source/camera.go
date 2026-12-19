package main

import (
	_ "embed"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"
)

//go:embed seam-model.json
var seamModel []byte

//go:embed seam.js
var seamCode []byte

//go:embed completion.js
var completionCode []byte

//go:embed sensor.js
var sensorCode []byte

type cameraSession struct {
	Session    string
	Epoch, Seq int64
	Last       time.Time
	Lost       bool
}

var camMu sync.Mutex
var localClient = &http.Client{Timeout: 3500 * time.Millisecond, Transport: &http.Transport{}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func station(path, token, kit string, after int64) ([]byte, error) {
	port, err := strconv.Atoi(os.Getenv("MAIX_PORT"))
	if err != nil || port < 1024 || port > 65535 {
		port = 18765
	}
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	method := "GET"
	if token != "" {
		method = "POST"
	}
	req, _ := http.NewRequest(method, base+"/api/"+path, nil)
	if kit != "" {
		req.Header.Set("X-Matter-Kit", kit)
	}
	if after > 0 {
		req.Header.Set("X-After-Frame", strconv.FormatInt(after, 10))
	}
	if token != "" {
		req.Header.Set("X-Session", token)
		req.Header.Set("Origin", base)
	}
	res, err := localClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, errors.New("camera service refused request")
	}
	return io.ReadAll(io.LimitReader(res.Body, 4<<20))
}

type cameraInfo struct {
	Running                     bool
	Token, Session, Source, Kit string
}

func setCamera(on bool, kit string) (cameraInfo, error) {
	var d cameraInfo
	get := func() error {
		b, e := station("state", "", "", 0)
		if e != nil {
			return e
		}
		if json.Unmarshal(b, &d) != nil || d.Token == "" {
			return errors.New("unexpected camera response")
		}
		return nil
	}
	if e := get(); e != nil {
		return d, e
	}
	if d.Running != on {
		action := "stop"
		if on {
			action = "start"
		}
		if _, e := station(action, d.Token, kit, 0); e != nil {
			return d, e
		}
		if on {
			if e := get(); e != nil {
				return d, e
			}
		}
	}
	return d, nil
}

func (s *server) localCamera(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" || r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("X-Matter") != "1" {
		http.Error(w, "denied", 403)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if r.URL.Path == "/camera" {
		camMu.Lock()
		defer camMu.Unlock()
		switch r.URL.Query().Get("do") {
		case "sample":
			s.Lock()
			active := s.vision.Mode == "camera"
			last := s.cam.Seq
			s.Unlock()
			if !active {
				http.Error(w, "未启动", 409)
				return
			}
			data, err := station("sample", "", "", last)
			if err != nil {
				http.Error(w, "相机服务无响应", 502)
				return
			}
			w.Write(data)
			return
		case "recover":
			// No reset, no new presentation. Only the current session may
			// recover a disconnected camera, and only for the same kit.
			var prior struct {
				Session string
				Epoch   int64
			}
			if json.NewDecoder(http.MaxBytesReader(w, r.Body, 512)).Decode(&prior) != nil {
				http.Error(w, "invalid recovery", 400)
				return
			}
			s.recoverCamera(w, prior.Session, prior.Epoch)
			return
		case "start":
			s.Lock()
			intake := r.URL.Query().Get("queue") == "1"
			canStart := func() bool { return s.vision.Mode == "" && (s.step > 0 || intake) && s.step < s.end() }
			ok := canStart()
			kit := "19507D"
			if s.isPlane {
				kit = "plane"
			}
			s.Unlock()
			if !ok {
				http.Error(w, "请停止其他输入并选择起始动作", 409)
				return
			}
			d, e := setCamera(true, kit)
			if e != nil || d.Session == "" || !d.Running {
				http.Error(w, "请用 Start-USB.cmd 启动相机服务，检查端口和设备占用", 502)
				return
			}
			s.Lock()
			defer s.Unlock()
			if !canStart() {
				http.Error(w, "状态已变化，请重试", 409)
				return
			}
			s.resumeUntil = time.Time{}
			s.cam = cameraSession{Session: d.Session, Epoch: s.cam.Epoch + 1, Last: time.Now()}
			s.vision = visionSession{visionStatus: visionStatus{Mode: "camera", Health: "等待首帧 · " + d.Source}}
			s.locations = inventory{}
			if s.step == 0 {
				s.step, s.status = 1, "ready"
			}
			if intake && d.Source != "demo" {
				if s.queue == nil {
					s.queue = s.fresh()
					s.step = 1
					s.status = "ready"
				}
				s.queue.frames = 0
				s.queueUpdate("")
			} else {
				s.queue = nil
				s.publish(s.step, s.status)
			}
			json.NewEncoder(w).Encode(map[string]any{"session": d.Session, "source": d.Source, "epoch": s.cam.Epoch})
			return
		case "stop":
			s.Lock()
			s.resumeUntil = time.Time{}
			if s.vision.Mode == "camera" {
				s.stopVision("已停止相机输入")
			}
			s.Unlock()
			_, e := setCamera(false, "")
			if e != nil {
				http.Error(w, "停止指令未确认，请查看相机窗口", 502)
				return
			}
			w.Write([]byte("{}"))
			return
		default:
			http.Error(w, "invalid", 400)
			return
		}
	}
	b, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 8192))
	if e != nil || len(b) == 0 {
		http.Error(w, "invalid", 400)
		return
	}
	s.Lock()
	defer s.Unlock()
	if r.URL.Path == "/locations" {
		if s.vision.Mode != "" || !s.readInventory(b) {
			http.Error(w, "请先停止自动输入并检查格位", 400)
			return
		}
		w.Write([]byte("{}"))
		return
	}
	var obs struct {
		Session, Event, Part string
		Parts                []string
		Epoch, Seq           int64
		Step                 int
		Locations            inventory
	}
	if json.Unmarshal(b, &obs) != nil || obs.Locations == nil || !obs.Locations.valid() {
		http.Error(w, "invalid", 400)
		return
	}
	if s.vision.Mode != "camera" || obs.Session != s.cam.Session || s.cam.Epoch != obs.Epoch || obs.Step != s.step || obs.Seq <= s.cam.Seq {
		s.vision.Ignored++
		http.Error(w, "stale", 409)
		return
	}
	v := &s.vision
	if (s.queue != nil) != (obs.Event == "subject") {
		http.Error(w, "invalid input mode", 409)
		return
	}
	if obs.Parts != nil && (s.queue == nil || (s.queue.Phase != "load" && s.queue.Phase != "pick" && s.queue.Phase != "join" && !(s.queue.Phase == "return" && s.step == 2)) || obs.Part != "" || len(obs.Parts) < 2 || len(obs.Parts) > 32) {
		http.Error(w, "invalid observation group", 400)
		return
	}
	switch obs.Event {
	case "subject", "idle", "pick", "wrong", "clear", "checking", "pass", "hold", "resume":
	default:
		http.Error(w, "unknown", 400)
		return
	}
	s.cam.Seq = obs.Seq
	s.cam.Last = time.Now()
	if s.cam.Lost {
		s.cam.Lost = false
		if s.status == "waiting" {
			s.change("resume")
		}
	}
	if s.status == "waiting" && obs.Event != "resume" {
		json.NewEncoder(w).Encode(map[string]any{"step": s.step, "epoch": s.cam.Epoch, "active": true, "status": s.status})
		return
	}
	v.Health = "接收中 · 识别帧 " + strconv.FormatInt(obs.Seq, 10)
	if obs.Event == "subject" {
		if obs.Parts != nil {
			s.queueBatch(obs.Parts, s.cam.Last)
		} else {
			s.queueSample(obs.Part, s.cam.Last)
		}
		json.NewEncoder(w).Encode(map[string]any{"step": s.step, "epoch": s.cam.Epoch, "revision": s.rev, "active": s.vision.Mode == "camera", "status": s.status})
		return
	}
	if obs.Event != "pass" && obs.Event != "wrong" {
		s.updateLocations(obs.Locations)
	} else {
		s.locations = obs.Locations
	}
	desc := ""
	switch obs.Event {
	case "pass":
		s.publish(s.step+1, "correct")
		s.cam.Epoch++
		desc = "装配通过"
		if s.step == s.end() {
			s.stopVision("八个动作已完成，灯板熄灭")
		}
	case "wrong":
		if s.status != "incorrect" {
			s.publish(s.step, "incorrect")
			desc = "拿错 · " + labels[obs.Part]
		}
	case "pick", "clear":
		if s.status == "incorrect" {
			s.change("clear")
			desc = "已解除拿错，仍需确认装配"
		}
		if obs.Event == "pick" {
			v.Health += " · 已拿对 " + labels[obs.Part]
		}
	case "checking":
		v.Health += " · 正在核对装配"
	case "hold":
		if s.status != "waiting" && s.change("waiting") {
			desc = "画面不清，暂停"
		}
	case "resume":
		if s.status == "waiting" && s.change("resume") {
			desc = "恢复识别"
		}
	}
	if desc != "" {
		v.Accepted++
		v.Last = "动作 " + strconv.Itoa(obs.Step) + " · " + desc
		v.At = time.Now().Format("15:04:05")
	}
	json.NewEncoder(w).Encode(map[string]any{"step": s.step, "epoch": s.cam.Epoch, "active": s.vision.Mode == "camera", "status": s.status})
}
func (s *server) cameraWatch() {
	for range time.Tick(time.Second) {
		s.Lock()
		if s.vision.Mode == "camera" && time.Since(s.cam.Last) > 4*time.Second && !s.cam.Lost && s.status != "waiting" {
			s.cam.Lost = true
			s.vision.Health = "相机或控制页中断 · 已冻结进度"
			s.change("waiting")
		}
		s.Unlock()
	}
}

// camMu serializes this with explicit stops. Don't hold the queue lock over I/O.
func (s *server) recoverCamera(w http.ResponseWriter, session string, epoch int64) {
	valid := func() bool {
		return session != "" && s.cam.Session == session && s.cam.Epoch == epoch &&
			s.vision.Mode == "camera" && s.step > 0 && s.step < s.end()
	}
	s.Lock()
	if !valid() {
		s.Unlock()
		http.Error(w, "stale", 409)
		return
	}
	kit := "19507D"
	if s.isPlane {
		kit = "plane"
	}
	s.Unlock()
	d, e := setCamera(true, kit)
	if e != nil || !d.Running || d.Session == "" || (d.Kit != "" && d.Kit != kit) {
		http.Error(w, "camera unavailable", 502)
		return
	}
	s.Lock()
	defer s.Unlock()
	if !valid() {
		http.Error(w, "stale", 409)
		return
	}
	if d.Session != s.cam.Session {
		s.cam.Session = d.Session
		s.cam.Seq = 0
		s.cam.Epoch++
	}
	if s.queue != nil {
		s.queue.frames = 0
	}
	s.vision.Health = "已重连 · 等待新帧"
	json.NewEncoder(w).Encode(map[string]any{"session": d.Session, "source": d.Source, "epoch": s.cam.Epoch, "step": s.step, "seq": s.cam.Seq})
}
