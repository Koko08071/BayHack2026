package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Configuration is local to the Windows server. No file paths come from HTTP.
type visionMap struct {
	StepField     string
	EventField    string
	SequenceField string
	Events        map[string]string
}
type visionStatus struct {
	Mode              string
	Accepted, Ignored int
	Last, At, Health  string
}
type visionSession struct {
	visionStatus
	mapping visionMap
	seq     int64
	stop    chan struct{}
}

func readLocal(dir, name string, max int64) ([]byte, error) {
	f, err := os.Open(filepath.Join(dir, name))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > max {
		return nil, errors.New("invalid file")
	}
	b, err := io.ReadAll(io.LimitReader(f, max+1))
	if int64(len(b)) > max {
		return nil, errors.New("too large")
	}
	return bytes.TrimPrefix(b, []byte("\xef\xbb\xbf")), err
}
func mappingFrom(dir string) (visionMap, error) {
	var m visionMap
	b, err := readLocal(dir, "vision-map.json", 65536)
	if err != nil || json.Unmarshal(b, &m) != nil || m.StepField == "" || m.EventField == "" || m.EventField == m.StepField || m.SequenceField == m.StepField || m.SequenceField == m.EventField || len(m.Events) == 0 {
		return m, errors.New("检查程序目录的 vision-map.json 与字段名")
	}
	for key, v := range m.Events {
		if strings.TrimSpace(key) == "" {
			return m, errors.New("空事件名")
		}
		switch v {
		case "next", "incorrect", "corrected", "waiting", "resume", "clear", "scan":
		default:
			return m, errors.New("映射中含不支持的动作")
		}
	}
	return m, nil
}

// Called under server.Mutex. A record can publish at most one new snapshot.
func (s *server) visionLine(line []byte) {
	v := &s.vision
	line = bytes.TrimSpace(bytes.TrimPrefix(line, []byte("\xef\xbb\xbf")))
	if len(line) == 0 {
		return
	}
	v.At = time.Now().Format("15:04:05")
	reject := func(reason string) { v.Ignored++; v.Last = reason }
	var raw map[string]json.RawMessage
	var step int
	var event string
	m := v.mapping
	if len(line) > 65536 || !utf8.Valid(line) || json.Unmarshal(line, &raw) != nil || json.Unmarshal(raw[m.StepField], &step) != nil || step < 1 || step > 8 || json.Unmarshal(raw[m.EventField], &event) != nil {
		reject("格式或字段无效")
		return
	}
	action, ok := m.Events[event]
	if !ok {
		reject("未映射的识别结果")
		return
	}
	if m.SequenceField != "" {
		var seq int64
		if json.Unmarshal(raw[m.SequenceField], &seq) != nil || seq <= 0 {
			reject("序号缺失或无效")
			return
		}
		if seq <= v.seq {
			reject("重复或过期序号")
			return
		}
		v.seq = seq
	}
	if s.step != step {
		reject("与当前步骤不符")
		return
	}
	var loc inventory
	if slots, exists := raw["locations"]; exists && (json.Unmarshal(slots, &loc) != nil || loc == nil || !loc.valid()) {
		reject("位置无效")
		return
	}
	status := s.status
	if status == "waiting" {
		status = s.beforeHold
	}
	// Reject invalid transitions before committing the associated grid.
	if action == "clear" && s.status != "incorrect" || action == "corrected" && status != "incorrect" ||
		action == "waiting" && s.status == "waiting" || action == "resume" && s.status != "waiting" ||
		action == "incorrect" && s.status == "incorrect" {
		reject("重复或无效的动作")
		return
	}
	if loc != nil {
		if action == "scan" || action == "waiting" {
			s.updateLocations(loc)
		} else {
			s.locations = loc
		}
	}
	var desc string
	switch action {
	case "scan":
		if raw["locations"] == nil {
			reject("缺少位置")
			return
		}
		desc = "更新格位"
	case "clear":
		if !s.change("clear") {
			reject("无需解除拿错")
			return
		}
		desc = "拿错已解除，等待装好"
	case "next", "corrected":

		// A definitive result after occlusion also ends the hold. Never broadcast
		// a temporary "resume" state before the actual verdict.
		s.publish(step+1, "correct")
		desc = "本步通过"
		if status == "incorrect" {
			desc = "纠正成功"
		}
		if step == 8 {
			desc += "，拼搭完成"
		}
	case "incorrect":

		s.publish(step, "incorrect")
		desc = "拼错，四格红灯"
	case "waiting", "resume":
		if !s.change(action) {
			reject("重复或无效的遮挡状态")
			return
		}
		if action == "waiting" {
			desc = "遮挡，暂停识别"
		} else {
			desc = "恢复识别"
		}
	default:
		reject("未知指令")
		return
	}
	v.Accepted++
	v.Last = "第 " + strconv.Itoa(step) + " 步 · " + desc
}

type tailCursor struct {
	info    os.FileInfo
	offset  int64
	last    []byte
	pending []byte
	discard bool
}

func openLog(path string) (*os.File, os.FileInfo, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		f.Close()
		return nil, nil, errors.New("invalid log")
	}
	return f, info, nil
}
func (c *tailCursor) start(path string) error {
	f, info, err := openLog(path)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	defer f.Close()
	// Only consume lines appended after start, even with a pre-existing partial line.
	c.info = info
	c.offset = info.Size()
	c.last = make([]byte, min(64, c.offset))
	if len(c.last) > 0 {
		if _, err = f.ReadAt(c.last, c.offset-int64(len(c.last))); err != nil {
			return err
		}
		c.discard = c.last[len(c.last)-1] != '\n'
	}
	return nil
}
func (c *tailCursor) poll(path string, emit func([]byte)) error {
	f, info, err := openLog(path)
	if err != nil {
		return err
	}
	defer f.Close()
	changed := c.info == nil || !os.SameFile(info, c.info) || info.Size() < c.offset
	if !changed && len(c.last) > 0 {
		prev := make([]byte, len(c.last))
		if _, err = f.ReadAt(prev, c.offset-int64(len(prev))); err != nil {
			return err
		}
		changed = !bytes.Equal(prev, c.last)
	}
	if changed {
		*c = tailCursor{info: info}
	}
	if info.Size() == c.offset {
		return nil
	}
	data := make([]byte, min(256*1024, info.Size()-c.offset))
	n, err := f.ReadAt(data, c.offset)
	if err != nil && err != io.EOF {
		return err
	}
	data = data[:n]
	c.offset += int64(n)
	c.last = append(c.last, data...)
	if len(c.last) > 64 {
		c.last = bytes.Clone(c.last[len(c.last)-64:])
	}
	for len(data) > 0 {
		line, rest, complete := bytes.Cut(data, []byte{'\n'})
		if !c.discard {
			if len(c.pending)+len(line) > 65536 {
				c.discard = true
				emit([]byte("oversized"))
			} else {
				c.pending = append(c.pending, line...)
				if complete {
					emit(c.pending)
				}
			}
		}
		if complete {
			c.pending = nil
			c.discard = false
		}
		data = rest
	}
	return nil
}

func (s *server) stopVision(reason string) {
	v := &s.vision
	if v.stop != nil {
		close(v.stop)
		v.stop = nil
	}
	if v.Mode == "replay" {
		s.updateLocations(inventory{})
	}
	if v.Mode == "camera" {
		s.cam.Epoch++
		s.updateLocations(inventory{})
		if s.step > 0 && s.step < s.end() && s.status == "waiting" {
			s.change("resume")
		}
	}
	v.Mode = ""
	v.Health = reason
	if s.queue != nil && s.step > 0 && s.step < s.end() {
		s.publish(s.step, "ready")
	}
}
func (s *server) visionAction(mode string) error {
	if mode == "stop" {
		s.stopVision("已停止，保留当前步骤")
		return nil
	}
	if s.vision.Mode != "" {
		return errors.New("请先停止当前输入")
	}
	if mode != "live" && mode != "replay" {
		return errors.New("未知输入方式")
	}
	m, err := mappingFrom(s.visionDir)
	if err != nil {
		return err
	}
	var cursor tailCursor
	var replay [][]byte
	path := filepath.Join(s.visionDir, "vision.jsonl")
	if mode == "live" {
		if s.step == 0 || s.step == 9 {
			return errors.New("请先在控制台选择开始步骤")
		}
		if err = cursor.start(path); err != nil {
			return errors.New("无法读取 vision.jsonl，请检查文件权限")
		}
	} else {
		b, e := readLocal(s.visionDir, "replay.jsonl", 1024*1024)
		if e != nil || len(bytes.TrimSpace(b)) == 0 {
			return errors.New("请检查程序目录的 replay.jsonl（最大 1 MB）")
		}
		replay = bytes.Split(bytes.TrimSpace(b), []byte{'\n'})
		s.locations = inventory{}
		s.change("1")
	}
	stop := make(chan struct{})
	s.vision = visionSession{mapping: m, stop: stop, visionStatus: visionStatus{Mode: mode, Health: "正在等待记录"}}
	go s.consumeVision(stop, path, cursor, replay)
	return nil
}
func (s *server) consumeVision(stop chan struct{}, path string, cursor tailCursor, replay [][]byte) {
	interval := 150 * time.Millisecond
	if replay != nil {
		interval = 1500 * time.Millisecond
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	emit := func(line []byte) {
		s.Lock()
		defer s.Unlock()
		if s.vision.stop != stop {
			return
		}
		s.visionLine(line)
		if s.step == 9 {
			s.stopVision("拼搭完成，已停止接收")
		}
	}
	for {
		select {
		case <-stop:
			return
		case <-ticker.C:
		}
		health := "监听中 · 只接收新增行"
		if replay != nil {
			emit(replay[0])
			replay = replay[1:]
			health = "回放中 · 每 1.5 秒读取一行"
		} else if err := cursor.poll(path, emit); err != nil {
			health = "等待 vision.jsonl 创建或恢复可读"
		}
		s.Lock()
		if s.vision.stop != stop {
			s.Unlock()
			return
		}
		s.vision.Health = health
		if replay != nil && len(replay) == 0 {
			s.stopVision("回放结束")
		}
		s.Unlock()
	}
}
