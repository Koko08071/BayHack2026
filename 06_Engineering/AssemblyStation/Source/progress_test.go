package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRecoverPickupAndRejectBrokenFile(t *testing.T) {
	s := newServer()
	path := filepath.Join(t.TempDir(), "queue")
	s.checkpoint = path
	s.queue = &itemQueue{Phase: "pick", Next: 1, Items: []queueItem{{"shell", 1, true}, {"axle", 4, false}}}
	s.publish(2, "ready")
	next := newServer()
	next.checkpoint = path
	if err := next.loadProgress(); err != nil {
		t.Fatal(err)
	}
	if next.step != 2 || next.vision.Mode != "" || next.queue == nil || !next.queue.Items[0].Taken || next.queue.Items[1].Taken {
		t.Fatal("incorrect resumed pickup")
	}
	if err := os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if next.loadProgress() == nil {
		t.Fatal("accepted truncated file")
	}
	next.queue = nil
	next.saveProgress()
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("stale queue")
	}
}
func TestPhoneEntry(t *testing.T) {
	s := newServer()
	post := func(id string) {
		r := httptest.NewRequest("POST", "http://127.0.0.1:18081/api/model", strings.NewReader(`{"modelId":"`+id+`","start":true}`))
		r.Header.Set("X-Matter", "1")
		r.RemoteAddr = "127.0.0.1:2345"
		w := httptest.NewRecorder()
		s.serveUSB(w, r)
		if w.Code != 200 || s.model() != id || s.queue == nil || s.vision.Mode != "" {
			t.Fatalf("%s %d %s", id, w.Code, w.Body)
		}
	}
	post("19507D")
	q := s.queue
	post("plane")
	post("19507D")
	if q != s.queue {
		t.Fatal("lost controller progress")
	}
	for _, path := range []string{"/state", "/camera", "/api/model-key", "/panel", "/"} {
		w := httptest.NewRecorder()
		s.serveUSB(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 404 {
			t.Fatal(path)
		}
	}
}
