package main

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"
)

func TestOrderedCuesAndHandoff(t *testing.T) {
	for _, boxes := range [][2]int{{1, 2}, {3, 1}, {3, 3}} {
		s := newServer()
		s.vision.Mode = "camera"
		q := newQueue()
		s.queue = q
		q.Items = []queueItem{{Box: boxes[0], Kind: "base"}, {Box: boxes[1], Kind: "cap"}}
		q.guide(1)
		s.queueUpdate("")
		first := 0
		if boxes[1] < boxes[0] {
			first = 1
		}
		check := func(mode string, side int) {
			t.Helper()
			cue, ok := s.snap["cue"].(*displayCue)
			if !ok || cue.Mode != mode || cue.Side != side || cue.Kind != queueRecipes[1][side] || cue.Index != side || cue.Box != boxes[side] {
				t.Fatalf("wrong projection %+v", cue)
			}
			want := dark()
			want[string(rune('0'+boxes[side]))] = []int{255, 180, 80}
			if !reflect.DeepEqual(s.goal, want) {
				t.Fatal(s.goal)
			}
		}
		check("single", first)
		now := time.Now()
		show := func(k string) {
			for i := 0; i < 10; i++ {
				now = now.Add(140 * time.Millisecond)
				s.queueSample(k, now)
			}
		}
		show(queueRecipes[1][first])
		check("assembly", 1-first)
		show("unknown")
		show("empty")
		raw, err := json.Marshal(s.snap)
		if err != nil {
			t.Fatal(err)
		}
		s = newServer()
		if err = s.restoreQueue(raw); err != nil {
			t.Fatal(err)
		}
		s.vision.Mode = "camera"
		s.queueUpdate("")
		check("assembly", 1-first)
		show(queueRecipes[1][1-first])
		if s.queue.Phase != "join" || !reflect.DeepEqual(s.goal, dark()) {
			t.Fatal("missing join")
		}
		show("empty")
		show("m1")
		if s.step != 2 || s.snap["completedThrough"] != 1 || s.queue.Phase != "return" || s.snap["cue"].(*displayCue).Mode != "store" {
			t.Fatal("missing store", s.step, s.queue)
		}
	}
}

func TestCompletedBodySurvivesPartialViews(t *testing.T) {
	s := newServer()
	s.step = 7
	s.vision.Mode = "camera"
	q := newQueue()
	s.queue = q
	q.Carry = "m6"
	q.Items = []queueItem{{Kind: "m6", Box: 4, Taken: true}, {Kind: "keys", Box: 2}, {Kind: "m1", Box: 1}}
	q.guide(7)
	s.queueUpdate("")
	now := time.Now()
	show := func(parts ...string) {
		for i := 0; i < 10; i++ {
			now = now.Add(155 * time.Millisecond)
			s.queueBatch(parts, now)
		}
	}
	for _, k := range []string{"m6", "shell", "m5", "m4", "empty", "unknown", "m7"} {
		show(k)
		if s.step != 7 || s.status == "incorrect" || q.Phase != "pick" || !q.Items[0].Taken || q.Items[1].Taken || s.goal["2"][1] != 180 || s.snap["completedThrough"] != 6 {
			t.Fatal("regression or bypass", k, q)
		}
	}
	show("dial")
	if s.status != "incorrect" {
		t.Fatal("wrong loose part suppressed")
	}
	show("m5", "keys")
	if s.status == "incorrect" || q.Phase != "join" || s.step != 7 {
		t.Fatal(q)
	}
	show("shell")
	show("m5")
	if s.status == "incorrect" || q.Phase != "join" || s.step != 7 {
		t.Fatal("old shape revoked confirmation", q)
	}
	show("m7")
	if s.step != 8 || s.snap["completedThrough"] != 7 || q.Carry != "m7" || s.goal["1"][1] != 180 {
		t.Fatal("step 8", q)
	}
	show("m1")
	for _, parts := range [][]string{{"m7", "cap"}, {"shell", "m1"}, {"m7", "dial"}, {"shell"}, {"m7"}, {"empty"}} {
		show(parts...)
		if s.status == "incorrect" || q.Phase != "join" || s.step != 8 {
			t.Fatal("repeated warning", parts, q)
		}
	}
	show("m8")
	show("m7")
	if s.step != 9 || s.snap["completedThrough"] != 8 || q.Phase != "done" || len(q.Items) != 1 || q.Items[0].Box != 1 {
		t.Fatal(q)
	}
	if !s.restartIntake() || s.snap["completedThrough"] != 0 || s.snap["cue"] != nil || len(s.queue.Items) > 0 {
		t.Fatal("old memory leaked")
	}
}

func TestResumeBatchIntakeBeforeLastAxle(t *testing.T) {
	s := newServer()
	raw := []byte(`{"step":1,"queue":{"Items":[{"Kind":"shell","Box":1,"Taken":false},{"Kind":"base","Box":2,"Taken":false},{"Kind":"wheel","Box":3,"Taken":false},{"Kind":"keys","Box":3,"Taken":false},{"Kind":"axle","Box":4,"Taken":false},{"Kind":"dial","Box":4,"Taken":false},{"Kind":"cap","Box":1,"Taken":false},{"Kind":"shell","Box":2,"Taken":false}],"Phase":"load","Next":3,"Release":false,"Message":"请展示下一批零件 · 入 3 号框","BatchSizes":[1,1,2,2,1,1]},"status":"ready"}`)
	if err := s.restoreQueue(raw); err != nil {
		t.Fatal(err)
	}
	q := s.queue
	if len(q.Items) != 8 || q.Next != 3 || s.snap["showAssembly"] != false {
		t.Fatal(q)
	}
	s.vision.Mode = "camera"
	s.queueUpdate("")
	now := time.Now()
	show := func(kind string) {
		for i := 0; i < 10; i++ {
			now = now.Add(145 * time.Millisecond)
			s.queueSample(kind, now)
		}
	}
	show("axle")
	show("empty")
	first := s.snap["cue"].(*displayCue)
	if len(q.Items) != 9 || first.Kind != "cap" || first.Box != 1 || first.Mode != "single" {
		t.Fatal(q, first)
	}
	show("cap")
	second := s.snap["cue"].(*displayCue)
	if !q.Items[6].Taken || second.Box != 2 || second.Kind != "base" || second.Mode != "assembly" || s.goal["1"][0] != 0 || s.goal["2"][1] != 180 {
		t.Fatal(q, second)
	}
}
