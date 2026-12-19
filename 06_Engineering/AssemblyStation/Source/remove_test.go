package main

import (
	"fmt"
	"net/http/httptest"
	"reflect"
	"testing"
	"time"
)

func removeRequest(s *server, index int, rev int64, part queueItem) int {
	url := fmt.Sprintf("http://127.0.0.1:8000/queue?do=remove&index=%d&rev=%d&box=%d&kind=%s", index, rev, part.Box, part.Kind)
	r := httptest.NewRequest("POST", url, nil)
	r.RemoteAddr = "127.0.0.1:30222"
	r.Header.Set("Origin", "http://127.0.0.1:8000")
	r.Header.Set("X-Matter", "1")
	w := httptest.NewRecorder()
	s.serve(w, r)
	return w.Code
}

func TestRemoveOneAndRejectReplayedClick(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	q := newQueue()
	s.queue = q
	q.Items = []queueItem{{Kind: "shell", Box: 1}, {Kind: "axle", Box: 2}, {Kind: "shell", Box: 1}, {Kind: "dial", Box: 1}}
	q.Next = 3
	s.queueUpdate("")
	rev := s.rev
	part := q.Items[0]
	if removeRequest(s, -1, rev, part) != 409 || removeRequest(s, 1, rev, part) != 409 || removeRequest(s, 4, rev, part) != 409 {
		t.Fatal("invalid selection accepted")
	}
	if removeRequest(s, 0, rev, part) != 200 || removeRequest(s, 2, rev, q.Items[2]) != 409 {
		t.Fatal("stale request or deletion failed")
	}
	if !reflect.DeepEqual(q.Items, []queueItem{{Kind: "axle", Box: 2}, {Kind: "shell", Box: 1}, {Kind: "dial", Box: 1}}) || q.Next != 3 || !reflect.DeepEqual(s.locations["shell"], []int{1}) {
		t.Fatal(q, s.locations)
	}
	now := time.Now()
	show := func(k string, n int) {
		for i := 0; i < n; i++ {
			now = now.Add(150 * time.Millisecond)
			s.queueSample(k, now)
		}
	}
	show("shell", 12)
	if len(q.Items) != 3 {
		t.Fatal("old detection restored a deleted item")
	}
	show("empty", 8)
	show("axle", 4)
	if len(q.Items) != 3 {
		t.Fatal("short false detection accepted")
	}
	show("axle", 5)
	if len(q.Items) != 4 || q.Items[3].Box != 3 {
		t.Fatal("fresh intake failed", q)
	}
}

func TestRemoveDuringAssemblyAndReplace(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	s.queue = newQueue()
	q := s.queue
	q.Items = []queueItem{{Kind: "base", Box: 1, Taken: true}, {Kind: "cap", Box: 3, Taken: true}}
	q.guide(1)
	s.queueUpdate("")
	if removeRequest(s, 1, s.rev, q.Items[1]) != 200 || q.Phase != "load" || s.step != 1 || q.Next != 3 || len(s.locations["cap"]) != 0 || s.goal["3"][1] != 180 {
		t.Fatal("missing part should return to intake", q, s.goal)
	}
	if !q.Items[0].Taken {
		t.Fatal("lost status of other part")
	}
}

func TestRemoveWhileStopped(t *testing.T) {
	s := newServer()
	s.queue = newQueue()
	s.queue.Items = []queueItem{{Kind: "cap", Box: 1}}
	s.queue.Next = 2
	s.queueUpdate("")
	if removeRequest(s, 0, s.rev, s.queue.Items[0]) != 200 || len(s.queue.Items) != 0 || s.queue.Next != 1 || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal("stopped inventory correction", s.queue, s.goal)
	}
}

func TestResumeEditedQueue(t *testing.T) {
	s := newServer()
	if err := s.restoreQueue([]byte(`{"step":1,"queue":{"Phase":"load","Next":3,"Items":[{"Kind":"base","Box":1},{"Kind":"cap","Box":2}]}}`)); err != nil {
		t.Fatal(err)
	}
	if s.vision.Mode != "" || !reflect.DeepEqual(s.goal, dark()) || len(s.queue.Items) != 2 || s.queue.Next != 3 {
		t.Fatal(s.queue, s.goal)
	}
	if removeRequest(s, 0, s.rev, s.queue.Items[0]) != 200 || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal("editing a stopped queue powered a lamp")
	}
	for _, bad := range []string{
		`{"step":0,"queue":{"Phase":"load","Next":1}}`,
		`{"step":1,"queue":{"Phase":"return","Next":1}}`,
		`{"step":1,"queue":{"Phase":"load","Next":1,"Items":[{"Kind":"cap","Box":5}]}}`,
	} {
		if s.restoreQueue([]byte(bad)) == nil {
			t.Fatal("accepted invalid queue", bad)
		}
	}
}
