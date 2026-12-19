package main

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSwitchPlane(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	s.queue = newQueue()
	s.queue.intake([]string{"cap", "base"})
	s.queueUpdate("")
	old := s.queue
	epoch := s.cam.Epoch
	if !s.selectModel("plane") || s.queue == old || s.cam.Epoch <= epoch || s.snap["showAssembly"] != false {
		t.Fatal("failed selection")
	}
	q := s.queue
	now := time.Now()
	show := func(parts ...string) {
		for i := 0; i < 10; i++ {
			now = now.Add(155 * time.Millisecond)
			s.queueBatch(parts, now)
		}
	}
	clear := func() { show("empty") }
	clear()
	show("white23", "wing", "corner", "slope", "curve", "tail")
	if q.OverLimit != 6 || len(q.Items) != 0 {
		t.Fatal(q)
	}
	for _, batch := range [][]string{
		{"white23", "wing", "corner", "slope", "curve"},
		{"white23", "wing", "corner", "slope", "curve"},
		{"white23", "tail", "jumper", "tile"},
		{"curve"}} {
		show(batch...)
		clear()
	}
	if len(q.Items) != 15 || q.Phase != "pick" || s.snap["showAssembly"] != true {
		t.Fatal("failed to start", q)
	}
	for step := 1; step <= 15; step++ {
		if step != s.step || q.Phase != "pick" || s.snap["step"] != step {
			t.Fatal(step, q, s.snap)
		}
		got := q.pair(step)
		if got[0] < 0 || got[1] < 0 {
			t.Fatal("missing input", q)
		}
		dst := min(q.Items[got[0]].Box, q.Items[got[1]].Box)
		pair := q.plan()[step]
		if step == 1 {
			show(pair[0])
		} else {
			show(q.output(step))
			if s.step != step || q.Phase != "pick" {
				t.Fatal("skipped pair", step)
			}
			show(pair[1], pair[0])
		}
		if q.Phase != "join" {
			t.Fatal(step, q, s.snap)
		}
		if step == 7 {
			revision := s.rev
			s.selectModel("plane")
			if revision != s.rev {
				t.Fatal("repeated command not idempotent")
			}
			s.selectModel("19507D")
			if s.queue != old || len(s.queue.Items) != 2 || s.step != 1 {
				t.Fatal("lost controller")
			}
			s.selectModel("plane")
			if s.queue != q || s.step != 7 || q.Phase != "join" {
				t.Fatal("lost plane")
			}
		}
		show(q.output(step))
		if s.step != step+1 || len(q.Items) != 16-step || q.Items[len(q.Items)-1].Box != dst {
			t.Fatal("merge", step, s.step, q)
		}
	}
	if q.Phase != "done" || q.Items[0].Kind != "a15" || s.step != 16 {
		t.Fatal(s.snap)
	}
}

func TestExternalModels(t *testing.T) {
	s := newServer()
	test := func(method, path, body, key string, want int) {
		r := httptest.NewRequest(method, "http://"+mockLANHost(2)+":8000"+path, strings.NewReader(body))
		r.RemoteAddr = mockLANHost(3)+":34214"
		r.Header.Set("X-Matter-Key", key)
		w := httptest.NewRecorder()
		s.serve(w, r)
		if w.Code != want {
			t.Fatal(method, path, w.Code, w.Body.Len())
		}
	}
	test("POST", "/api/model", `{"modelId":"plane"}`, "", 403)
	test("GET", "/api/model-key", "", "", 403)
	test("POST", "/api/model", `{"modelId":"n/a"}`, s.selectionKey, 400)
	test("GET", "/display/plane", "", "", 200)
	if s.isPlane {
		t.Fatal("GET changed assembly")
	}
	test("POST", "/api/model", `{"modelId":"plane"}`, s.selectionKey, 200)
	if !s.isPlane {
		t.Fatal("no switch")
	}
	test("POST", "/api/model", `{"modelId":"19507D","revision":1}`, s.selectionKey, 409)
	for _, path := range []string{"/display", "/display/19507D", "/plane.js", "/three.min.js", "/models/plane.glb", "/api/model"} {
		test("GET", path, "", "", 200)
	}
	test("POST", "/api/model", `{"modelId":"19507D"}`, s.selectionKey, 200)
	if s.isPlane {
		t.Fatal("switch back")
	}
}
