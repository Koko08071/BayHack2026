package main

import (
	"encoding/json"
	"reflect"
	"strconv"
	"strings"
)

type inventory map[string][]int

var labels = map[string]string{"base": "摇杆座", "cap": "摇杆帽", "shell": "壳片", "axle": "十字轴", "wheel": "长条", "dial": "旋钮", "keys": "四键", "stick": "摇杆"}

func (loc inventory) valid() bool {
	for k, ids := range loc {
		if labels[k] == "" || len(ids) > 4 {
			return false
		}
		prev := 0
		for _, id := range ids {
			if id <= prev || id > 4 {
				return false
			}
			prev = id
		}
	}
	return true
}
func dark() frame { return frame{"1": {0, 0, 0}, "2": {0, 0, 0}, "3": {0, 0, 0}, "4": {0, 0, 0}} }
func (s *server) illumination() (frame, string) {
	f := dark()
	if s.step == 0 || s.step == s.end() {
		return f, ""
	}
	if s.status == "waiting" {
		return s.goal, "暂停核对 · 保持灯光"
	}
	if s.status == "incorrect" {
		for k := range f {
			f[k] = []int{255, 0, 0}
		}
		if s.queue != nil && (s.queue.OverLimit > 0 || s.queue.Phase == "pick" || s.queue.Phase == "join") {
			return f, s.queue.Message
		}
		return f, "请放回拿错的部件"
	}
	if s.queue != nil && s.vision.Mode == "camera" {
		return s.queue.lights(s.step)
	}
	if s.isPlane {
		if s.queue != nil {
			return f, s.queue.Message
		}
		return f, ""
	}
	targets := s.snap["targetParts"].([]any)
	var hints []string
	for _, t := range targets {
		part := t.(string)
		ids := s.locations[part]
		if len(ids) == 0 {
			hints = append(hints, labels[part]+"待定位")
			continue
		}
		if len(ids) > 1 && part != "shell" && part != "axle" {
			hints = append(hints, labels[part]+"位置冲突")
			continue
		}
		var bins []string
		for _, id := range ids {
			key := strconv.Itoa(id)
			f[key] = []int{255, 180, 80}
			bins = append(bins, key)
		}
		hints = append(hints, labels[part]+" "+strings.Join(bins, " 或 ")+" 格")
	}
	return f, strings.Join(hints, " · ")
}
func (s *server) updateLocations(loc inventory) bool {
	if loc == nil || !loc.valid() || reflect.DeepEqual(s.locations, loc) {
		return false
	}
	s.locations = loc
	goal, hint := s.illumination()
	if !reflect.DeepEqual(goal, s.goal) || hint != s.snap["hint"] {
		s.publish(s.step, s.status)
	}
	return true
}
func (s *server) readInventory(raw json.RawMessage) bool {
	var loc inventory
	if json.Unmarshal(raw, &loc) != nil || loc == nil || !loc.valid() {
		return false
	}
	s.updateLocations(loc)
	return true
}
