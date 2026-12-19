package main

import (
	"reflect"
	"slices"
	"testing"
	"time"
)

func TestBatchLoad(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	s.queue = newQueue()
	q := s.queue
	now := time.Now()
	show := func(n int, parts ...string) {
		for i := 0; i < n; i++ {
			now = now.Add(160 * time.Millisecond)
			s.queueBatch(parts, now)
			slices.Reverse(parts)
		}
	}
	clear := func() { show(8, "empty") }
	show(4, "base", "cap")
	show(4, "cap", "axle", "base", "axle")
	if len(q.Items) != 0 {
		t.Fatal("unstable subset accepted", q)
	}
	show(10, "base", "cap", "axle", "axle", "keys", "dial")
	if s.status != "incorrect" || len(q.Items) != 0 || q.Next != 1 || q.Release {
		t.Fatal("over limit", q)
	}
	for _, rgb := range s.goal {
		if !reflect.DeepEqual(rgb, []int{255, 0, 0}) {
			t.Fatal("not red", s.goal)
		}
	}
	show(10, "base", "cap", "axle")
	if len(q.Items) != 3 || q.Next != 2 || !q.Release || s.status != "ready" || s.goal["1"][1] != 180 || s.goal["2"][1] != 0 {
		t.Fatal("batch and light", q, s.goal)
	}
	for _, p := range q.Items {
		if p.Box != 1 {
			t.Fatal(p)
		}
	}
	show(10, "cap", "axle")
	show(10, "unknown")
	show(10, "wheel")
	if len(q.Items) != 3 || q.Next != 2 {
		t.Fatal("partial removal registered twice")
	}
	clear()
	if q.Release || s.goal["2"][1] != 180 {
		t.Fatal("did not switch after clearing", q, s.goal)
	}
	show(10, "cap", "wheel")
	if len(q.Items) != 3 || q.Next != 2 || !q.Release || s.goal["2"][1] != 180 {
		t.Fatal("duplicate should reject whole group", q)
	}
	clear()
	show(10, "wheel", "shell")
	if q.Next != 3 || len(q.Items) != 5 || q.Items[4].Box != 2 {
		t.Fatal(q)
	}
	if !s.queueCommand("undo") || q.Next != 2 || len(q.Items) != 3 || s.goal["2"][1] != 180 {
		t.Fatal("undo batch", q)
	}
	clear()
	show(10, "shell", "shell")
	if !s.removeItem(4, 2, "shell") || q.Next != 3 || len(q.Items) != 4 {
		t.Fatal("manual removal changed batch destination", q)
	}
	show(10, "shell")
	if len(q.Items) != 4 {
		t.Fatal("removed item came back")
	}
	clear()
	show(10, "wheel", "keys")
	clear()
	show(10, "dial")
	clear()
	show(10, "shell", "axle")
	if len(q.Items) != 9 || q.Items[8].Box != 1 || q.Next != 2 {
		t.Fatal("rotation", q)
	}
	clear()
	if q.Phase != "pick" || !reflect.DeepEqual(s.locations["axle"], []int{1}) {
		t.Fatal(q, s.locations)
	}
	show(10, "base")
	show(10, "base", "cap")
	if s.step != 1 || len(q.Items) != 9 || !q.Items[0].Taken || !q.Items[1].Taken || q.Phase != "join" {
		t.Fatal("group misread as assembly")
	}
	show(10, "m1")
	if s.step != 2 || len(q.Items) != 8 || q.Items[7].Box != 1 || q.Items[7].Kind != "m1" {
		t.Fatal("same box merge", q)
	}
}

func TestFivePerBox(t *testing.T) {
	s := newServer()
	s.vision.Mode = "camera"
	s.queue = newQueue()
	q := s.queue
	now := time.Now()
	show := func(parts ...string) {
		for i := 0; i < 10; i++ {
			now = now.Add(160 * time.Millisecond)
			s.queueBatch(parts, now)
		}
	}
	show("base", "cap", "axle", "axle", "wheel", "keys")
	if s.status != "incorrect" || q.OverLimit != 6 || len(q.Items) != 0 || q.Next != 1 {
		t.Fatal("six not blocked", q)
	}
	show("base", "cap", "axle", "axle", "wheel")
	if s.status != "ready" || q.OverLimit != 0 || len(q.Items) != 5 || q.Next != 2 || s.goal["1"][1] != 180 {
		t.Fatal("five should fit", q)
	}
	if !s.queueCommand("undo") || len(q.Items) != 0 || q.Next != 1 {
		t.Fatal("undo five", q)
	}
	show("empty")
	show("base", "cap", "axle", "axle")
	for _, k := range []string{"shell", "keys", "wheel"} {
		show("empty")
		show(k)
	}
	show("empty")
	if q.Next != 1 || q.remaining() != 1 {
		t.Fatal("rotation", q)
	}
	show("shell", "dial")
	if s.status != "incorrect" || q.Next != 1 || len(q.Items) != 7 || q.OverLimit != 2 {
		t.Fatal("cumulative overflow", q)
	}
	for _, rgb := range s.goal {
		if !reflect.DeepEqual(rgb, []int{255, 0, 0}) {
			t.Fatal("not red", s.goal)
		}
	}
	show("dial")
	if s.status != "ready" || q.Next != 2 || len(q.Items) != 8 || q.Items[7].Box != 1 {
		t.Fatal("reduce to remaining", q)
	}
	show("empty")
	show("shell")
	show("empty")
	if q.Phase != "pick" || len(q.Items) != 9 {
		t.Fatal("kit ready", q)
	}
}

func TestSkipFullBox(t *testing.T) {
	q := newQueue()
	q.intake([]string{"base", "cap", "axle", "axle", "wheel"})
	for _, k := range []string{"shell", "keys", "dial"} {
		q.intake([]string{k})
	}
	if q.Next != 2 {
		t.Fatal("did not skip full box", q)
	}
	q.intake([]string{"shell"})
	if len(q.Items) != 9 || q.Items[8].Box != 2 {
		t.Fatal("last piece", q)
	}
}
