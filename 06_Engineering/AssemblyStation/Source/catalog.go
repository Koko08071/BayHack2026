package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

//go:embed plane.json
var planeJSON []byte

//go:embed Plane.glb
var planeGLB []byte

//go:embed plane.js
var planeJS []byte

//go:embed plane.html
var planeHTML []byte

var plane struct {
	Steps []struct{ Kind, Title, Action string }
	Parts map[string][]any
}

var planeRecipes = [][2]string{{}}
var planeCounts = map[string]int{}
var planeNames = map[string]string{}

func init() {
	if err := json.Unmarshal(planeJSON, &plane); err != nil {
		panic(err)
	}
	for i, row := range plane.Steps {
		prior := "a" + strconv.Itoa(i)
		if i == 0 {
			prior = row.Kind
		}
		planeRecipes = append(planeRecipes, [2]string{prior, row.Kind})
		planeCounts[row.Kind]++
		planeNames[row.Kind] = plane.Parts[row.Kind][0].(string)
		planeNames["a"+strconv.Itoa(i+1)] = []string{"前机身", "对齐的机身", "左翼机身", "双翼机身", "加长机身", "弧头机身", "前舱底板组件", "完整舱底组件", "前窗机身", "双窗机身", "带尾翼机身", "尾翼居中组件", "完整机尾组件", "左翼尖组件", "黄翼飞机"}[i]
	}
}
func (q *itemQueue) plan() [][2]string {
	if q.Plane {
		return planeRecipes
	}
	return queueRecipes
}
func (q *itemQueue) total() int { return len(q.plan()) - 1 }
func (q *itemQueue) size() int {
	if q.Plane {
		return len(plane.Steps)
	}
	return 9
}
func (q *itemQueue) output(i int) string {
	if q.Plane {
		return "a" + strconv.Itoa(i)
	}
	return "m" + strconv.Itoa(i)
}
func (s *server) end() int {
	if s.isPlane {
		return len(planeRecipes)
	}
	return 9
}
func (s *server) fresh() *itemQueue { q := newQueue(); q.Plane = s.isPlane; return q }
func (s *server) model() string {
	if s.isPlane {
		return "plane"
	}
	return "19507D"
}

type savedProgress struct {
	Step           int
	Queue          *itemQueue
	Status, Before string
	Standby        bool
}

func (s *server) selectModel(id string) bool {
	if id == s.model() {
		return true
	}
	if s.vision.Mode != "" && s.vision.Mode != "camera" {
		return false
	}
	if s.saved == nil {
		s.saved = map[string]savedProgress{}
	}
	s.resumeUntil = time.Time{}
	s.saved[s.model()] = savedProgress{s.step, s.queue, s.status, s.beforeHold, s.standby}
	s.isPlane = id == "plane"
	next, ok := s.saved[id]
	if !ok {
		next = savedProgress{Step: 1, Status: "ready", Standby: true}
	}
	s.step, s.queue, s.status, s.beforeHold, s.standby = next.Step, next.Queue, next.Status, next.Before, next.Standby
	s.locations = inventory{}
	s.cam.Epoch++
	s.cam.Last = time.Now()
	s.cam.Lost = false
	s.vision.Last = ""
	if s.vision.Mode == "camera" && s.queue == nil {
		s.step, s.status = 1, "ready"
		s.queue = s.fresh()
		s.queue.Release, s.queue.recheck = true, true
		s.queue.Message = "模型已切换 · 请先清空 5 号区域"
	}
	if s.queue != nil {
		s.queue.frames = 0
		s.queue.candidate = ""
		s.queueUpdate("")
	} else {
		s.publish(s.step, s.status)
	}
	return true
}

func (s *server) planeState(n int, status string) {
	m := s.snap
	m["modelId"] = "plane"
	m["totalSteps"] = s.end() - 1
	m["step"] = n
	m["status"] = status
	m["targetParts"] = []any{}
	if n == 0 {
		return
	}
	if n == s.end() {
		m["type"] = "completed"
		m["title"] = "黄翼飞机拼搭完成"
		return
	}
	row := plane.Steps[n-1]
	m["type"] = "assembly_state"
	m["animationId"] = fmt.Sprintf("plane-%02d", n)
	m["title"] = row.Title
	m["guide"] = row.Action
	m["targetParts"] = []any{row.Kind}
	if n > 1 {
		m["targetParts"] = []any{planeRecipes[n][0], row.Kind}
	}
	if status == "incorrect" && s.queue != nil {
		m["error"] = map[string]string{"message": s.queue.Message}
	}
}

func newSelectionKey() string {
	if k := os.Getenv("MATTER_MODEL_KEY"); k != "" {
		return k
	}
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}
func modelID(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "plane", "飞机", "黄翼飞机":
		return "plane"
	case "19507d", "controller", "手柄":
		return "19507D"
	}
	return ""
}
func (s *server) selection(w http.ResponseWriter, r *http.Request, ip net.IP) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	s.Lock()
	defer s.Unlock()
	if r.Method == "POST" {
		origin := r.Header.Get("Origin")
		local := ip.IsLoopback() && r.Header.Get("X-Matter") == "1" && (r.Host == "localhost" || strings.HasPrefix(r.Host, "localhost:") || strings.HasPrefix(r.Host, "127.0.0.1:"))
		key := r.Header.Get("X-Matter-Key")
		if (origin != "" && origin != "http://"+r.Host) || (!local && (key == "" || subtle.ConstantTimeCompare([]byte(key), []byte(s.selectionKey)) != 1)) {
			http.Error(w, "model selection denied", 403)
			return
		}
		var req struct {
			ModelId  string
			Revision int64
			Start    bool
		}
		payload, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1024))
		if err != nil || json.Unmarshal(payload, &req) != nil || modelID(req.ModelId) == "" {
			http.Error(w, "invalid modelId", 400)
			return
		}
		if req.Revision != 0 && req.Revision != s.rev {
			http.Error(w, "stale revision", 409)
			return
		}
		if (req.Start && s.vision.Mode != "" && s.vision.Mode != "camera") || !s.selectModel(modelID(req.ModelId)) {
			http.Error(w, "stop replay first", 409)
			return
		}
		// Opening an in-progress model is idempotent. Only initialise an idle kit.
		// Phone selection never silently powers on the PC camera.
		if req.Start && s.queue == nil && s.step <= 1 && s.status != "correct" {
			s.step, s.status, s.standby = 1, "ready", false
			s.queue = s.fresh()
			s.queueUpdate("")
		}
	} else if r.Method != "GET" {
		http.Error(w, "method", 405)
		return
	}
	phase, hint := "", ""
	if s.queue != nil {
		phase, hint = s.queue.Phase, s.queue.Message
	}
	json.NewEncoder(w).Encode(map[string]any{"phase": phase, "message": hint, "camera": s.vision.Mode == "camera", "cue": s.snap["cue"], "modelId": s.model(), "step": s.step, "totalSteps": s.end() - 1, "revision": s.rev, "display": "/display/" + s.model(), "models": []string{"19507D", "plane"}})
}
func planeAsset(w http.ResponseWriter, r *http.Request) bool {
	switch r.URL.Path {
	case "/models/plane.glb", "/models/Plane.glb":
		w.Header().Set("Content-Type", "model/gltf-binary")
		http.ServeContent(w, r, "Plane.glb", time.Time{}, bytes.NewReader(planeGLB))
	case "/plane.js":
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write([]byte("window.planeKit="))
		w.Write(planeJSON)
		w.Write([]byte(";\n"))
		w.Write(planeJS)
	case "/three.min.js":
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		core, _, found := bytes.Cut(assembly, []byte(";(()=>{const root=document.getElementById("))
		if !found {
			http.Error(w, "no renderer", 500)
			return true
		}
		w.Write(core)
	default:
		return false
	}
	return true
}
