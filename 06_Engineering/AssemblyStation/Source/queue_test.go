package main

import (
	"reflect"
	"strconv"
	"testing"
	"time"
)

func TestSingleZoneQueue(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	s.queue = newQueue()
	now := time.Now()
	show := func(k string) {
		for i := 0; i < 10; i++ {
			now = now.Add(170 * time.Millisecond)
			s.queueSample(k, now)
		}
	}
	put := func(k string) { show(k); show("empty") }
	show("base")
	show("base")
	if len(s.queue.Items) != 1 {
		t.Fatal("duplicate intake")
	}
	show("empty")
	for _, k := range []string{"cap", "shell", "axle", "axle", "shell", "wheel", "dial", "keys"} {
		put(k)
	}
	q := s.queue
	for i, p := range q.Items {
		if p.Box != i%4+1 {
			t.Fatal("wrong box", p)
		}
	}
	if q.Phase != "pick" || len(q.Items) != 9 {
		t.Fatal(q)
	}
	show("dial")
	if s.status != "incorrect" || s.goal["4"][0] != 255 || s.goal["4"][1] != 0 || len(q.Items) != 9 {
		t.Fatal("wrong pick")
	}
	show("empty")
	for i, recipe := range queueRecipes {
		if i == 0 {
			continue
		}
		before := len(q.Items)
		ids := q.pair(i)
		if i < 3 {
			first := 0
			if q.Items[ids[1]].Box < q.Items[ids[0]].Box {
				first = 1
			}
			put(recipe[first])
			if q.Phase != "pick" || !q.Items[ids[first]].Taken || q.Items[ids[1-first]].Taken {
				t.Fatal("first pickup lost", q)
			}
			put(recipe[1-first])
		} else {
			put(recipe[1])
		}
		if q.Phase != "join" {
			t.Fatal(i, q)
		}
		merged := "m" + strconv.Itoa(i)
		show(merged)
		show(merged)
		if s.step != i+1 || len(q.Items) != before-1 {
			t.Fatalf("did not advance on visible assembly %d %+v", i, q)
		}
		got := q.Items[len(q.Items)-1]
		if got.Kind != merged || got.Box != []int{0, 1, 3, 1, 1, 1, 1, 1, 1}[i] {
			t.Fatal("logical box", got)
		}
		goal := dark()
		switch {
		case i == 1:
			if q.Phase != "return" || got.Taken {
				t.Fatal(q)
			}
			goal[strconv.Itoa(got.Box)] = []int{255, 180, 80}
		case i < 8:
			if q.Phase != "pick" || !got.Taken || q.Carry != merged || q.Release {
				t.Fatal("expected carry", q)
			}
			next := q.Items[q.pair(i + 1)[1]]
			goal[strconv.Itoa(next.Box)] = []int{255, 180, 80}
		default:
			if q.Phase != "done" || q.Carry != "" || q.Release {
				t.Fatal("should finish immediately", q)
			}
		}
		if !reflect.DeepEqual(s.goal, goal) {
			t.Fatal(i, s.goal, goal)
		}
		show("unknown")
		if s.step != i+1 {
			t.Fatal("occlusion advanced step")
		}
		show("empty")
		if s.step != i+1 || (i < 8 && q.Phase != "pick") || (i == 8 && q.Phase != "done") {
			t.Fatal("no advance", s.step)
		}
	}
	if len(q.Items) != 1 || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal(q, s.goal)
	}
}

func TestOrderedPickup(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	q := newQueue()
	s.queue = q
	q.Items = []queueItem{{Kind: "base", Box: 2}, {Kind: "cap", Box: 1}, {Kind: "shell", Box: 3}, {Kind: "axle", Box: 4}}
	q.guide(1)
	s.queueUpdate("")
	now := time.Now()
	show := func(n int, k ...string) {
		for i := 0; i < n; i++ {
			now = now.Add(140 * time.Millisecond)
			s.queueBatch(k, now)
		}
	}
	if s.goal["1"][1] != 180 || s.goal["2"][0] != 0 {
		t.Fatal("expected only first bin", s.goal)
	}
	show(10, "base")
	if s.status != "incorrect" || q.Items[0].Taken {
		t.Fatal("out of order", q)
	}
	show(10, "empty")
	show(10, "base", "cap")
	if q.Items[0].Taken || q.Items[1].Taken {
		t.Fatal("both at once bypassed first pick", q)
	}
	show(10, "empty")
	show(4, "cap")
	show(1, "unknown")
	show(4, "cap")
	if q.Items[1].Taken {
		t.Fatal("unsteady pickup")
	}
	before := s.cam.Epoch
	show(8, "cap")
	show(10, "cap")
	show(10, "empty")
	show(10, "m1")
	if s.step != 1 || q.Phase != "pick" || q.Items[0].Taken || !q.Items[1].Taken || s.goal["1"][0] != 0 || s.goal["2"][1] != 180 || s.cam.Epoch != before+1 {
		t.Fatal("second prompt", q, s.goal)
	}
	for _, k := range [][]string{{"cap", "cap"}, {"base", "dial"}, {"base", "cap", "axle"}, {"base", "cap", "keys", "shell"}} {
		show(10, k...)
		if s.status != "incorrect" || q.Phase != "pick" || len(q.Items) != 4 {
			t.Fatal("wrong combination", k, q)
		}
		for _, rgb := range s.goal {
			if !reflect.DeepEqual(rgb, []int{255, 0, 0}) {
				t.Fatal("expected all red", s.goal)
			}
		}
	}
	show(4, "cap", "base")
	show(1, "unknown")
	show(4, "base", "cap")
	if q.Phase != "pick" {
		t.Fatal("unstable pair")
	}
	show(7, "cap", "base")
	if q.Phase != "join" || !q.Items[0].Taken || !q.Items[1].Taken || s.status != "ready" || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal("pair rejected", q, s.goal)
	}
	for _, k := range [][]string{{"base", "cap"}, {"cap"}, {"empty"}, {"base"}, {"unknown"}} {
		show(12, k...)
		if s.status != "ready" || q.Phase != "join" || s.step != 1 {
			t.Fatal("assembling", k, q)
		}
	}
	show(10, "base", "dial")
	if s.status != "incorrect" {
		t.Fatal("wrong pair in join")
	}
	show(10, "cap", "base")
	if s.status != "ready" {
		t.Fatal("not recovered")
	}
	show(4, "m1")
	if s.step != 1 {
		t.Fatal("early merge")
	}
	show(10, "m1")
	if s.step != 2 || q.Phase != "return" || len(q.Items) != 3 || q.Items[2].Box != 1 {
		t.Fatal("merge", q)
	}
	show(10, "m2")
	if s.step != 2 {
		t.Fatal("skipped return")
	}
	show(10, "empty")
	show(10, "m2")
	if s.step != 2 || q.Phase != "pick" || s.goal["3"][1] != 180 || s.goal["4"][0] != 0 {
		t.Fatal("bypassed next pair", q)
	}
}

func TestRestoreFinishedKit(t *testing.T) {
	s := newServer()
	if err := s.restoreQueue([]byte(`{"step":0,"queue":null}`)); err != nil || s.step != 0 || s.queue != nil || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal("expected idle workbench", err)
	}
	if err := s.restoreQueue([]byte(`{"step":9,"queue":{"Phase":"done","Next":2,"Items":[{"Kind":"m8","Box":1}]}}`)); err != nil {
		t.Fatal(err)
	}
	if s.step != 9 || s.status != "correct" || s.vision.Mode != "" || !reflect.DeepEqual(s.goal, dark()) || s.queue.Items[0].Kind != "m8" {
		t.Fatal(s.step, s.status, s.goal)
	}
	for _, raw := range []string{
		`{"step":9,"queue":{"Phase":"pick","Next":1}}`,
		`{"step":9,"queue":{"Phase":"done","Next":1,"Items":[{"Kind":"shell","Box":1}]}}`,
		`{"step":8,"queue":{"Phase":"done","Next":1,"Items":[{"Kind":"m8","Box":1}]}}`,
	} {
		if s.restoreQueue([]byte(raw)) == nil {
			t.Fatal("accepted invalid finish", raw)
		}
	}
}
func TestQueueMinimum(t *testing.T) {
	for _, ab := range [][2]int{{1, 2}, {1, 4}, {2, 3}, {4, 2}, {3, 3}} {
		q := newQueue()
		q.Items = []queueItem{{Kind: "base", Box: ab[0]}, {Kind: "cap", Box: ab[1]}}
		q.merge(1)
		slot := min(ab[0], ab[1])
		expected := dark()
		expected[strconv.Itoa(slot)] = []int{255, 180, 80}
		lights, _ := q.lights(2)
		if len(q.Items) != 1 || q.Items[0] != (queueItem{Kind: "m1", Box: slot}) || !reflect.DeepEqual(lights, expected) {
			t.Fatal(ab, q)
		}
	}
}

func TestContinuousAssemblyAndVisibility(t *testing.T) {
	s := newServer()
	visible := func(want bool) {
		t.Helper()
		if s.snap["showAssembly"] != want {
			t.Fatal("display", s.step, s.queue, s.snap["showAssembly"])
		}
	}
	visible(false)
	s.vision.Mode = "camera"
	s.queue = newQueue()
	s.queueUpdate("")
	visible(false)
	now := time.Now()
	show := func(n int, parts ...string) {
		for i := 0; i < n; i++ {
			now = now.Add(145 * time.Millisecond)
			s.queueBatch(parts, now)
		}
	}
	show(10, "base", "cap", "axle")
	show(8, "empty")
	if s.queueCommand("assemble") {
		t.Fatal("partial kit started")
	}
	visible(false)
	show(10, "shell", "shell", "axle")
	show(8, "empty")
	show(10, "wheel", "dial", "keys")
	visible(false)
	show(8, "empty")
	visible(true)
	if !s.queueCommand("load") {
		t.Fatal("refill")
	}
	visible(false)
	if !s.queueCommand("assemble") {
		t.Fatal("resume")
	}
	visible(true)
	for i := 1; i <= 8; i++ {
		if i >= 3 {
			show(12, "m"+strconv.Itoa(i-1))
			if s.queue.Phase != "pick" || s.step != i || s.status == "incorrect" {
				t.Fatal("holding a part must not advance", i, s.queue)
			}
			if i == 3 {
				show(10, "m2", "wheel")
				if s.status != "incorrect" || s.step != 3 {
					t.Fatal("wrong add-on passed")
				}
			}
		}
		if i <= 2 {
			show(8, []string{"", "base", "axle"}[i])
		}
		show(8, queueRecipes[i][:]...)
		if s.queue.Phase != "join" || s.step != i {
			t.Fatal("pair", i, s.queue)
		}
		product := "m" + strconv.Itoa(i)
		show(4, product)
		show(1, "unknown")
		if s.step != i {
			t.Fatal("early completion", i)
		}
		show(3, product)
		if s.step != i+1 {
			t.Fatal("short occlusion blocked fit", i, s.queue)
		}
		visible(true)
	}
	if s.queue.Phase != "done" || s.vision.Mode != "" || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal(s.queue, s.goal)
	}
	s.change("reset")
	visible(false)
	s.change("next")
	visible(false)
	s.change("1")
	visible(true)
}

func TestRestartKeepsCameraAndDropsOldFrames(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	s.cam = cameraSession{Epoch: 10, Seq: 50, Session: "existing"}
	s.step = 3
	s.queue = &itemQueue{Phase: "join", Next: 4, Carry: "m2", Items: []queueItem{{Box: 3, Kind: "m2", Taken: true}, {Box: 4, Kind: "axle", Taken: true}}}
	s.queueUpdate("")
	if !s.restartIntake() || s.cam.Epoch != 11 || s.cam.Seq != 50 || s.cam.Session != "existing" || s.vision.Mode != "camera" {
		t.Fatal(s.cam)
	}
	q := s.queue
	if s.step != 1 || q.Phase != "load" || q.Next != 1 || len(q.Items) != 0 || q.Carry != "" || !q.Release || s.snap["showAssembly"] != false || s.goal["1"][1] != 180 {
		t.Fatal(q, s.goal)
	}
	now := time.Now()
	for _, k := range []string{"axle", "empty", "base"} {
		for i := 0; i < 12; i++ {
			now = now.Add(160 * time.Millisecond)
			s.queueSample(k, now)
		}
		if k != "base" && len(q.Items) != 0 {
			t.Fatal("residual part entered the new round", q)
		}
	}
	if len(q.Items) != 1 || q.Items[0].Kind != "base" || q.Items[0].Box != 1 {
		t.Fatal(q)
	}
}

func TestRestorePreviousReturn(t *testing.T) {
	for _, phase := range []string{"return", "pick"} {
		s := newServer()
		if err := s.restoreQueue([]byte(`{"step":3,"queue":{"Phase":"` + phase + `","Release":true,"Next":1,"Items":[{"Kind":"axle","Box":2},{"Kind":"m2","Box":1}]}}`)); err != nil {
			t.Fatal(err)
		}
		q := s.queue
		lights, _ := q.lights(3)
		if q.Phase != "pick" || q.Carry != "m2" || q.Release || !q.Items[1].Taken || lights["1"][0] != 0 || lights["2"][1] != 180 {
			t.Fatal(q, lights)
		}
	}
}

func TestTwoOpenHousingsAreNotAWrongPickOrACompletedJoin(t *testing.T) {
	s := newServer()
	s.step = 4
	s.vision.Mode = "camera"
	q := &itemQueue{Phase: "pick", Next: 1, Carry: "m3", Items: []queueItem{{"shell", 1, false}, {"m3", 1, true}, {"wheel", 3, false}}}
	s.queue = q
	q.guide(4)
	s.status = "ready"
	now := time.Now()
	show := func(parts ...string) {
		for j := 0; j < 14; j++ {
			now = now.Add(145 * time.Millisecond)
			s.queueBatch(parts, now)
		}
	}
	show("shell", "shell")
	if q.Phase != "pick" || q.Items[0].Taken || s.status == "incorrect" {
		t.Fatal("ambiguous pair is not a pickup", q)
	}
	show("shell", "m3")
	rev := s.rev
	show("shell", "shell")
	if s.step != 4 || q.Phase != "join" || s.status != "ready" || s.rev != rev || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal("confirmed covers regressed", q, s.goal)
	}
	show("m3", "m3")
	if s.status != "incorrect" {
		t.Fatal("double-counted front")
	}
	show("shell", "wheel")
	if s.status != "incorrect" {
		t.Fatal("unrelated part ignored")
	}
	show("shell", "shell")
	if s.status != "ready" || s.step != 4 {
		t.Fatal(q)
	}
	show("m4")
	if s.step != 5 || q.Carry != "m4" || len(q.Items) != 2 {
		t.Fatal("did not merge once", q)
	}
	show("wheel", "m4")
	show("wheel", "shell")
	if s.step != 5 || s.status != "ready" || q.Phase != "join" {
		t.Fatal("loose bar passed or alarmed", q)
	}
}
