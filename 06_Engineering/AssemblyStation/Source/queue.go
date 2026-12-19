package main

import (
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Intake is batched. Assembly latches each pickup separately, then verifies one fitted output.
type queueItem struct {
	Kind  string
	Box   int
	Taken bool
}
type itemQueue struct {
	Plane       bool `json:",omitempty"`
	OverLimit   int  `json:",omitempty"`
	Items       []queueItem
	Phase       string
	Next        int
	Release     bool
	Message     string
	Refill      string `json:",omitempty"`
	Carry       string `json:",omitempty"`
	BatchSizes  []int  `json:",omitempty"`
	recheck     bool
	candidate   string
	since, last time.Time
	frames      int
}

var queueRecipes = [][2]string{{}, {"base", "cap"}, {"shell", "axle"}, {"m2", "axle"}, {"m3", "shell"}, {"m4", "wheel"}, {"m5", "dial"}, {"m6", "keys"}, {"m7", "m1"}}
var assembledNames = []string{"", "摇杆组件", "单轴正壳", "双轴正壳", "合拢壳体", "长条壳体", "背面组件", "四键主体", "完整手柄"}

func queueName(k string) string {
	if len(k) == 2 && k[0] == 'm' && k[1] >= '1' && k[1] <= '8' {
		return assembledNames[k[1]-'0']
	}
	if name := planeNames[k]; name != "" {
		return name
	}
	return labels[k]
}

const boxCapacity = 5

func (q *itemQueue) remaining() int {
	slots := boxCapacity
	for _, p := range q.Items {
		if p.Box == q.Next {
			slots--
		}
	}
	return slots
}

// Keep a batch intact. Only skip boxes which are already completely full.
func (q *itemQueue) skipFull() {
	for i := 0; i < 4 && q.remaining() <= 0; i++ {
		q.Next = q.Next%4 + 1
	}
}

func newQueue() *itemQueue {
	return &itemQueue{Phase: "load", Next: 1, Items: []queueItem{}, Message: fmt.Sprintf("每框最多 %d 件 · 本批入 1 号框", boxCapacity)}
}

// Explicit handoff across a local update. Do not restore camera credentials,
// connections, frame counters or hardware settings from the old process.
func (s *server) restoreQueue(raw []byte) error {
	var saved struct {
		Step   int
		Queue  *itemQueue
		Status string
	}
	saved.Step = -1
	if err := json.Unmarshal(raw, &saved); err != nil {
		return err
	}
	q := saved.Queue
	if saved.Step == 0 && q == nil {
		s.change("reset")
		return nil
	}
	if q == nil && saved.Step >= 1 && saved.Step <= 8 && (saved.Status == "ready" || saved.Status == "correct") {
		s.standby = false
		s.publish(saved.Step, saved.Status)
		return nil
	}
	if q == nil || saved.Step < 1 || saved.Step > q.total()+1 || q.Next < 1 || q.Next > 4 || len(q.Items) > q.size() {
		return fmt.Errorf("invalid queue snapshot")
	}
	var counts [5]int
	for _, p := range q.Items {
		if p.Box < 1 || p.Box > 4 || queueName(p.Kind) == "" || (planeNames[p.Kind] != "") != q.Plane {
			return fmt.Errorf("invalid queue item")
		}
		counts[p.Box]++
		if counts[p.Box] > boxCapacity {
			return fmt.Errorf("box capacity exceeded")
		}
	}
	q.skipFull()
	remaining := len(q.Items)
	for i := len(q.BatchSizes) - 1; i >= 0; i-- {
		n := q.BatchSizes[i]
		if n < 1 || n > remaining {
			return fmt.Errorf("invalid batch size")
		}
		for _, p := range q.Items[remaining-n : remaining] {
			if p.Box != q.Items[remaining-1].Box {
				return fmt.Errorf("mixed batch destinations")
			}
		}
		remaining -= n
	}
	// Migrate work already in progress when upgrading from mandatory returns.
	// The lower-numbered bin stays recorded even when its model is in use.
	if !q.Plane && saved.Step >= 3 && saved.Step <= 8 && len(q.Items) > 0 {
		last := q.Items[len(q.Items)-1].Kind
		if q.Phase == "return" && saved.Step == 8 && last == "m8" && len(q.Items) == 1 {
			saved.Step, q.Phase, q.Release = 9, "done", false
		} else if (q.Phase == "pick" || q.Phase == "return" || q.Phase == "join") && last == queueRecipes[saved.Step][0] {
			q.Carry = last
			if q.Phase == "return" {
				q.Phase = "pick"
			}
		}
	}
	status := "ready"
	if (saved.Step == q.total()+1) != (q.Phase == "done") {
		return fmt.Errorf("invalid finish step")
	}
	switch q.Phase {
	case "done":
		if len(q.Items) != 1 || q.Items[0].Kind != q.output(q.total()) || q.Items[0].Taken || q.Release {
			return fmt.Errorf("invalid finished kit")
		}
		status = "correct"
		q.Message = "全部组装完成"
	case "load":
	case "pick", "join":
		// A confirmed pickup survives a service handoff. Never trust a join
		// phase without its matching item records.
		q.Release = false
		q.guide(saved.Step)
	case "return":
		status = "correct"
		if len(q.Items) == 0 || saved.Step < 2 {
			return fmt.Errorf("missing assembly")
		}
		last := q.Items[len(q.Items)-1].Kind
		if saved.Step != 2 || last != "m1" {
			return fmt.Errorf("missing assembly")
		}
	default:
		return fmt.Errorf("invalid queue phase")
	}
	s.isPlane = q.Plane
	s.queue, s.step, s.status = q, saved.Step, status
	s.queueUpdate("")
	return nil
}
func (q *itemQueue) pair(step int) [2]int {
	ids := [2]int{-1, -1}
	if step < 1 || step > q.total() {
		return ids
	}
	for side, k := range q.plan()[step] {
		for i, p := range q.Items {
			if p.Kind == k {
				ids[side] = i
				break
			}
		}
	}
	return ids
}
func (q *itemQueue) merge(step int) {
	ids := q.pair(step)
	if ids[0] < 0 || ids[1] < 0 {
		return
	}
	box := min(q.Items[ids[0]].Box, q.Items[ids[1]].Box)
	out := []queueItem{}
	for i, p := range q.Items {
		if i != ids[0] && i != ids[1] {
			out = append(out, p)
		}
	}
	q.Items = append(out, queueItem{Kind: q.output(step), Box: box})
	q.BatchSizes = nil
	q.Carry = ""
	q.Release = false
	q.recheck = false
	result := &q.Items[len(q.Items)-1]
	if step == q.total() {
		q.Phase = "done"
		q.Message = "全部组装完成"
		return
	}
	if q.plan()[step+1][0] == result.Kind {
		// Keep the assigned box for later merges, but do not send the
		// user back to a bin to retrieve the part already in their hand.
		q.Carry = result.Kind
		result.Taken = true
		q.guide(step + 1)
		return
	}
	q.Phase = "return"
	q.Release = true
	q.Message = fmt.Sprintf("%s装配通过 · 请放回 %d 号框", queueName(q.output(step)), box)
}

// Only an output unused by the next step needs a storage prompt.
// A reused result stays checked out. It needs no second pickup.
func (s *server) finishAssembly() {
	q := s.queue
	ids := q.pair(s.step)
	if ids[0] < 0 || ids[1] < 0 {
		q.guide(s.step)
		s.queueUpdate(q.Message)
		return
	}
	q.merge(s.step)
	s.step++
	s.cam.Epoch++
	s.status = "correct"
	q.frames = 0
	if q.Phase == "done" {
		s.stopVision("全部动作已完成")
	}
	note := q.Message
	if q.Carry != "" {
		note = queueName(q.Carry) + "装配通过 · " + q.Message
	}
	s.queueUpdate(note)
}
func (q *itemQueue) lights(step int) (frame, string) {
	goal := dark()
	light := func(i int) { goal[strconv.Itoa(i)] = []int{255, 180, 80} }
	switch q.Phase {
	case "load":
		box := q.Next
		if q.Release && !q.recheck && len(q.Items) > 0 {
			box = q.Items[len(q.Items)-1].Box
		}
		light(box)
	case "return":
		light(q.Items[len(q.Items)-1].Box)
	case "pick":
		if c := q.cue(step); c != nil {
			light(c.Box)
		}
	}
	return goal, q.Message
}

// Side is the GLB recipe side (0 = body, 1 = attachment). Index identifies
// one physical instance, including duplicates in a single bin.
type displayCue struct {
	Mode  string `json:"mode"`
	Index int    `json:"index"`
	Side  int    `json:"side"`
	Box   int    `json:"box"`
	Kind  string `json:"kind"`
	Label string `json:"label"`
}

func (q *itemQueue) cue(step int) *displayCue {
	makeCue := func(mode string, index, side int) *displayCue {
		p := q.Items[index]
		return &displayCue{mode, index, side, p.Box, p.Kind, queueName(p.Kind)}
	}
	if q.Phase == "return" && len(q.Items) > 0 {
		return makeCue("store", len(q.Items)-1, 0)
	}
	if q.Phase != "pick" && q.Phase != "join" {
		return nil
	}
	ids := q.pair(step)
	if ids[0] < 0 || ids[1] < 0 {
		return nil
	}
	first := 0
	a, b := q.Items[ids[0]], q.Items[ids[1]]
	// A carried body is already in hand, even if its logical bin is larger.
	if a.Kind != q.Carry && b.Box < a.Box {
		first = 1
	}
	if ids[0] == ids[1] {
		if a.Taken {
			return nil
		}
		return makeCue("single", ids[0], 0)
	}
	if !a.Taken && !b.Taken {
		return makeCue("single", ids[first], first)
	}
	next := 1 - first
	if !q.Items[ids[first]].Taken {
		next = first
	}
	return makeCue("assembly", ids[next], next)
}

func (q *itemQueue) guide(step int) {
	ids := q.pair(step)
	q.Phase = "pick"
	q.Refill = ""
	for side, i := range ids {
		if i < 0 {
			q.Phase = "load"
			q.Refill = q.plan()[step][side]
			q.Message = "请先录入" + queueName(q.Refill)
			return
		}
		if q.Items[i].Kind == q.Carry {
			q.Items[i].Taken = true
		}
	}
	a, b := &q.Items[ids[0]], &q.Items[ids[1]]
	if q.Plane && step == 1 {
		q.Message = fmt.Sprintf("取 %d 号框的一块白色 2×3 板，凸点向上，短边朝自己", a.Box)
		if a.Taken {
			q.Phase = "join"
			q.Message = "将前机身竖向平放，保持约一秒"
		}
		return
	}
	if a.Taken && b.Taken {
		q.Phase = "join"
		q.Message = "两件已核对 · 请拼装并展示" + queueName(q.output(step))
		return
	}
	c := q.cue(step)
	if c.Mode == "single" {
		q.Message = fmt.Sprintf("先取 %d 号框的%s，放到 5 号区", c.Box, c.Label)
		return
	}
	held := q.Items[ids[1-c.Side]]
	confirmed := "已取" + queueName(held.Kind)
	if held.Kind == q.Carry {
		confirmed = queueName(held.Kind) + "已装好"
	}
	q.Message = fmt.Sprintf("%s · 再取 %d 号框的%s", confirmed, c.Box, c.Label)
}

func (q *itemQueue) assembledKind(k string, step int) bool {
	for i := 1; i < step; i++ {
		if q.output(i) == k {
			return true
		}
	}
	return false
}

// A completed item can look like a prior stage when turned or partly
// covered. Only suppress regressions of a verified item currently in use.
// This evidence may not count as a new pickup or a new fitted output.
func (q *itemQueue) partialView(kind, seen string, step int) bool {
	for i := step - 1; i > 0; i-- {
		if kind != q.output(i) {
			continue
		}
		for _, part := range q.plan()[i] {
			if part == seen || q.partialView(part, seen, i) {
				return true
			}
		}
		return false
	}
	return false
}

func (s *server) checkPair(parts []string) {
	q := s.queue
	ids := q.pair(s.step)
	if ids[0] < 0 || ids[1] < 0 {
		q.guide(s.step)
		s.status = "ready"
		s.queueUpdate(q.Message)
		return
	}
	c := q.cue(s.step)
	// Repeated frames, a gap between pickups, or a partial view of a
	// previously completed body must not clear an existing confirmation.
	known := func(k string) bool {
		for _, i := range ids {
			p := q.Items[i]
			if !p.Taken {
				continue
			}
			if p.Kind == k {
				return true
			}
			// During pickup, a loose control is still a real wrong-part
			// candidate. A housing that lost its visible features is not.
			if q.Phase == "join" || k == "shell" || q.assembledKind(k, s.step) {
				if q.partialView(p.Kind, k, s.step) {
					return true
				}
			}
		}
		return false
	}
	pick := q.Phase == "pick" && c != nil
	single := len(parts) == 1
	if pick {
		match := single && parts[0] == c.Kind
		if len(parts) == 2 && parts[0] != parts[1] && c.Mode == "assembly" {
			// A clearly identified new item still counts if the other
			// detection is a partial view of the recorded body.
			match = (parts[0] == c.Kind && known(parts[1])) || (parts[1] == c.Kind && known(parts[0]))
		}
		if match {
			q.Items[c.Index].Taken = true
			q.guide(s.step)
			q.frames = 0
			s.cam.Epoch++
			s.status = "ready"
			s.queueUpdate(q.Message)
			return
		}
	}
	recognized := single && known(parts[0])
	if len(parts) == 2 && parts[0] != parts[1] {
		recognized = known(parts[0]) && known(parts[1])
	}
	// Two shell faces can look identical when the shafts are shadowed.
	// This neutral observation can neither take a part nor prove closure.
	if !q.Plane && s.step == 4 && q.Carry == "m3" && q.Items[ids[0]].Taken &&
		len(parts) == 2 && parts[0] == "shell" && parts[1] == "shell" {
		recognized = true
	}
	prev := q.Message
	q.guide(s.step)
	status := "ready"
	switch {
	case recognized:
	case single && parts[0] == q.output(s.step):
		// An already assembled object cannot substitute for either pickup.
		if pick {
			q.Message = fmt.Sprintf("请先单独展示 %d 号框的%s", c.Box, c.Label)
		}
	case pick && c.Mode == "single" && len(parts) == 2 && slices.Contains(parts, c.Kind) && slices.Contains(parts, q.Items[ids[1-c.Side]].Kind):
		q.Message = fmt.Sprintf("请按顺序取件 · 先单独展示 %d 号框的%s", c.Box, c.Label)
	default:
		status = "incorrect"
		got := make([]string, len(parts))
		for i, k := range parts {
			got[i] = queueName(k)
		}
		if pick {
			q.Message = fmt.Sprintf("拿错 · %s · 请取 %d 号框的%s", strings.Join(got, "、"), c.Box, c.Label)
		} else {
			q.Message = "拿错 · " + strings.Join(got, "、") + " · 请展示" + queueName(q.output(s.step))
		}
	}
	if q.Message == prev && s.status == status {
		return
	}
	s.status = status
	s.queueUpdate(q.Message)
}

// The caller checks the snapshot revision while holding the server lock. Indices
// refer to the complete queue, including duplicate parts in the same box.
func (s *server) removeItem(index, box int, kind string) bool {
	q := s.queue
	if q == nil || s.step < 1 || s.step > q.total() || s.status == "waiting" ||
		(s.vision.Mode != "" && s.vision.Mode != "camera") || index < 0 || index >= len(q.Items) ||
		(q.Phase == "return" && index == len(q.Items)-1) {
		return false
	}
	p := q.Items[index]
	if p.Box != box || p.Kind != kind {
		return false
	}
	// Individual deletion must not rewind the box while its siblings remain.
	rewind := index == len(q.Items)-1
	end := len(q.Items)
	for i := len(q.BatchSizes) - 1; i >= 0; i-- {
		end -= q.BatchSizes[i]
		if index < end {
			continue
		}
		q.BatchSizes[i]--
		if q.BatchSizes[i] == 0 {
			q.BatchSizes = slices.Delete(q.BatchSizes, i, i+1)
		} else {
			rewind = false
		}
		break
	}
	if kind == q.Carry {
		q.Carry = ""
	}
	q.Items = append(q.Items[:index], q.Items[index+1:]...)
	q.frames = 0
	s.cam.Epoch++
	q.OverLimit = 0
	note := fmt.Sprintf("已删除 %d 号框的%s", box, queueName(kind))
	if q.Phase != "return" {
		if q.Phase != "load" {
			q.guide(s.step)
		}
		if q.Phase == "load" && (rewind || q.Refill == kind) {
			q.Next = box
		}
		// A stationary detection must leave the frame before it can be added again.
		q.Release, q.recheck = true, true
		q.Message = note + " · 请先移出识别区"
		s.status = "ready"
	}
	s.queueUpdate(note)
	return true
}
func (s *server) queueUpdate(note string) {
	q := s.queue
	if q.Phase == "load" {
		q.skipFull()
	}
	s.locations = inventory{}
	for box := 1; s.vision.Mode == "camera" && box <= 4; box++ {
		for _, p := range q.Items {
			if p.Box != box {
				continue
			}
			ids := s.locations[p.Kind]
			if len(ids) == 0 || ids[len(ids)-1] != box {
				s.locations[p.Kind] = append(ids, box)
			}
		}
	}
	if note != "" {
		v := &s.vision
		v.Last = note
		v.At = time.Now().Format("15:04:05")
		v.Accepted++
	}
	s.publish(s.step, s.status)
}

// Restart the guided workflow in place. Keep the source, camera sequence,
// display sockets and panel connection, but invalidate in-flight observations.
func (s *server) restartIntake() bool {
	if s.queue == nil || (s.vision.Mode != "camera" && s.vision.Mode != "") {
		return false
	}
	s.cam.Epoch++
	s.step, s.status, s.beforeHold = 1, "ready", ""
	s.queue = s.fresh()
	s.queue.Release, s.queue.recheck = true, true
	s.queue.Message = "重新分框 · 请先清空 5 号区域，再从 1 号框开始"
	s.queueUpdate(s.queue.Message)
	return true
}
func (s *server) queueCommand(action string) bool {
	q := s.queue
	if q == nil || s.step < 1 || s.step > q.total() || s.status == "waiting" || q.Phase == "return" {
		return false
	}
	switch action {
	case "assemble":
		if q.Phase != "load" || q.Release || q.OverLimit != 0 || (s.step == 1 && len(q.Items) < q.size() && q.Refill == "") {
			return false
		}
		q.guide(s.step)
	case "load":
		if q.Phase != "pick" {
			return false
		}
		q.Phase = "load"
		q.Message = fmt.Sprintf("继续录入 · 本批入 %d 号框", q.Next)
		// Refilling inventory must not revoke previously verified inputs.
	case "undo":
		if q.Phase != "load" || len(q.Items) == 0 {
			return false
		}
		last := q.Items[len(q.Items)-1]
		if last.Kind[0] == 'm' || (q.Plane && strings.HasPrefix(last.Kind, "a")) {
			return false
		}
		n := 1
		if i := len(q.BatchSizes) - 1; i >= 0 {
			n = q.BatchSizes[i]
			q.BatchSizes = q.BatchSizes[:i]
		}
		q.Items = q.Items[:len(q.Items)-n]
		q.Next = last.Box
		q.Release, q.recheck = true, true
		q.Message = fmt.Sprintf("已撤销 %d 号框本批 %d 件 · 请清空 5 号区域", last.Box, n)
	default:
		return false
	}
	q.frames = 0
	s.cam.Epoch++
	q.OverLimit = 0
	s.status = "ready"
	s.queueUpdate(q.Message)
	return true
}
func (s *server) queueSample(k string, now time.Time) {
	s.queueBatch([]string{k}, now)
}

// Validate the full multiset before changing any item or advancing the light.
func (q *itemQueue) intake(parts []string) {
	if len(parts) > q.remaining() {
		q.OverLimit = len(parts)
		q.Message = fmt.Sprintf("录入超限 · %d 号框最多 %d 件，还可放 %d 件，当前检测到 %d 件", q.Next, boxCapacity, q.remaining(), len(parts))
		return
	}
	q.Release = true
	q.recheck = true
	if q.Refill != "" && (len(parts) != 1 || parts[0] != q.Refill) {
		q.Message = "请单独补录" + queueName(q.Refill) + "，移出后重试"
		return
	}
	available := map[string]int{"shell": 2, "axle": 2, "base": 1, "cap": 1, "dial": 1, "keys": 1, "wheel": 1}
	if q.Plane {
		available = map[string]int{}
		for k, count := range planeCounts {
			available[k] = count
		}
	}
	if q.Refill != "" {
		available[q.Refill] = max(1, available[q.Refill])
	}
	for _, p := range q.Items {
		available[p.Kind]--
	}
	names := make([]string, 0, len(parts))
	for _, kind := range parts {
		name := queueName(kind)
		if name == "" || available[kind] <= 0 || len(q.Items)+len(parts) > q.size() {
			q.Message = "本批未录入 · 请核对零件种类和数量，移出后重试"
			if name != "" && available[kind] <= 0 {
				q.Message = "本批未录入 · " + name + "重复或超量，请移出后重试"
			}
			return
		}
		available[kind]--
		names = append(names, name)
	}
	for _, k := range parts {
		q.Items = append(q.Items, queueItem{Kind: k, Box: q.Next})
	}
	q.BatchSizes = append(q.BatchSizes, len(parts))
	q.Message = fmt.Sprintf("%s → %d 号框 · 共 %d 件，请全部移出", strings.Join(names, "、"), q.Next, len(parts))
	q.Next = q.Next%4 + 1
	q.skipFull()
	q.recheck = false
}

func (s *server) queueBatch(parts []string, now time.Time) {
	q := s.queue
	if q == nil || s.step < 1 || s.step > q.total() || len(parts) == 0 {
		return
	}
	if q.Phase == "load" {
		// A stationary, already accepted batch is still visible during removal.
		limit := boxCapacity
		if !q.Release {
			limit = q.remaining()
		}
		if len(parts) > limit {
			q.frames = 0
			if s.status != "incorrect" || q.OverLimit != len(parts) {
				q.OverLimit = len(parts)
				s.status = "incorrect"
				q.Message = fmt.Sprintf("录入超限 · 检测到 %d 件，每框最多 %d 件，%d 号框还可放 %d 件", len(parts), boxCapacity, q.Next, limit)
				if q.Release {
					q.Message = "录入超限 · 请先清空 5 号区域"
				}
				s.queueUpdate(q.Message)
			}
			return
		}
	}
	k := parts[0]
	key := k
	// A new loose part can replace the stored joystick without a blank frame.
	replaced := !q.Plane && q.Phase == "return" && s.step == 2 && len(parts) == 1 && (k == "shell" || k == "axle")
	if len(parts) > 1 {
		if q.Phase != "load" && q.Phase != "pick" && q.Phase != "join" {
			q.frames = 0
			return
		}
		// Detection order can change between frames. Keep the same multiplicities.
		sorted := slices.Clone(parts)
		slices.Sort(sorted)
		key = "batch:" + strings.Join(sorted, ",")
		k = ""
	}
	// Fingers may briefly obscure a fitted feature. Only a short unknown
	// gap can bridge two matching views. It never counts as a matching frame.
	if q.Phase == "join" && key == "unknown" && q.candidate == q.output(s.step) && q.frames > 0 && now.Sub(q.last) <= 300*time.Millisecond {
		return
	}
	if key != q.candidate || now.Sub(q.last) > 1200*time.Millisecond || q.frames == 0 {
		q.frames = 0
		q.since = now
		q.candidate = key
	}
	q.frames++
	q.last = now
	threshold := 350 * time.Millisecond
	minFrames := 3
	if q.Phase == "load" && k != "empty" || q.recheck && k == "empty" {
		threshold, minFrames = 650*time.Millisecond, 5
	}
	if len(parts) > 1 {
		threshold = 900 * time.Millisecond
	}
	assembled := q.Phase == "join" && k == q.output(s.step)
	if (q.Phase == "pick" || replaced) && k != "empty" {
		threshold, minFrames = 600*time.Millisecond, 5
	}
	if q.Phase == "join" && k != "empty" {
		threshold, minFrames = 950*time.Millisecond, 5
	}
	if q.frames < minFrames || now.Sub(q.since) < threshold || k == "unknown" {
		return
	}
	if q.OverLimit != 0 {
		q.OverLimit = 0
		if k != "empty" {
			s.status = "ready"
			if q.Release {
				q.Message = "请将上批零件全部移出 5 号区域"
				s.queueUpdate(q.Message)
				return
			}
		}
	}
	if replaced {
		q.Release = false
		q.guide(s.step)
		s.checkPair(parts)
		return
	}
	if assembled && !q.recheck {
		s.finishAssembly()
		return
	}
	if k == "empty" {
		wasDirty := q.Release || s.status == "incorrect"
		if !wasDirty && q.Phase != "pick" {
			return
		}
		q.Release = false
		q.recheck = false
		s.status = "ready"
		switch q.Phase {
		case "return":
			s.cam.Epoch++
			q.guide(s.step)
			s.queueUpdate(q.Message)
			return
		case "load":
			if len(q.Items) >= q.size() || q.Refill != "" {
				q.guide(s.step)
			} else {
				q.Message = fmt.Sprintf("请展示下一批零件 · 入 %d 号框", q.Next)
			}
		default:
			previous := q.Message
			q.guide(s.step)
			if previous == q.Message && !wasDirty {
				return
			}
		}
		s.queueUpdate("")
		return
	}
	if q.Release {
		return
	}
	for _, part := range parts {
		if queueName(part) == "" {
			return
		}
	}
	switch q.Phase {
	case "load":
		q.intake(parts)
		s.queueUpdate(q.Message)
	case "pick", "join":
		s.checkPair(parts)
	}
}
