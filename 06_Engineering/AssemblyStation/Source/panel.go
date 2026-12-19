package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"reflect"
	"strconv"
	"strings"
	"time"
)

// All fields are guarded by server.Mutex. Only runPanel makes hardware requests.
type panelState struct {
	Address                     string
	Active, Stopping, Confirmed bool
	Message                     string
	Groups                      frame
	At                          string
	Writes                      int
	generation                  uint64
}

func panelURL(address string) (string, error) {
	raw := strings.TrimSpace(address)
	if !strings.Contains(raw, "://") {
		raw = "http://" + raw
	}
	u, err := url.Parse(raw)
	bad := errors.New("请填写灯板的局域网 IPv4 地址，请使用配网后的设备地址")
	if err != nil || u.Scheme != "http" || u.User != nil || u.Host != u.Hostname() || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || (u.Path != "" && u.Path != "/" && u.Path != "/api") {
		return "", bad
	}
	ip, err := netip.ParseAddr(u.Hostname())
	if err != nil || !ip.Is4() || !ip.IsPrivate() {
		return "", bad
	}
	return "http://" + ip.String(), nil
}

// Some firmware serializers use 0/1 for boolean flags.
type flag bool

func (f *flag) UnmarshalJSON(b []byte) error {
	switch string(b) {
	case "true", "1":
		*f = true
	case "false", "0":
		*f = false
	default:
		return errors.New("invalid flag")
	}
	return nil
}

type boardReply struct {
	IP          string
	Setup, Busy flag
	Groups      [][]*int
	Error       string
}

func contact(c *http.Client, base string, target frame) (frame, error) {
	method, path, body := "GET", "/api/state", []byte(nil)
	if target != nil {
		if !valid(target) {
			return nil, errors.New("四格指令无效")
		}
		method, path = "POST", "/api"
		body, _ = json.Marshal(target)
	}
	req, err := http.NewRequest(method, base+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	if target != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("Cache-Control", "no-cache")
	res, err := c.Do(req)
	if err != nil {
		return nil, errors.New("无法连接灯板，请核对电源、Wi-Fi 和 IP")
	}
	defer res.Body.Close()
	var d boardReply
	data, err := io.ReadAll(io.LimitReader(res.Body, 16385))
	parsed := err == nil && len(data) <= 16384 && json.Unmarshal(data, &d) == nil
	if bool(d.Busy) || d.Error == "busy" {
		return nil, errors.New("灯板正在配网")
	}
	if bool(d.Setup) || d.Error == "wifi_first" || d.Error == "setup_only" {
		return nil, errors.New("请先完成配网，使用联网后的 IP")
	}
	if res.StatusCode != 200 || d.Error != "" {
		return nil, fmt.Errorf("灯板拒绝请求（HTTP %d）", res.StatusCode)
	}
	if !parsed || "http://"+d.IP != base || len(d.Groups) != 4 {
		return nil, errors.New("未收到匹配该 IP 的四格状态，请检查地址和固件")
	}
	f := frame{}
	for i, row := range d.Groups {
		if len(row) != 3 {
			return nil, errors.New("灯板 RGB 格式异常")
		}
		key := strconv.Itoa(i + 1)
		for _, ch := range row {
			if ch == nil || *ch < 0 || *ch > 255 {
				return nil, errors.New("灯板 RGB 数值异常")
			}
			f[key] = append(f[key], *ch)
		}
	}
	return f, nil
}

func (s *server) signalPanel() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}
func (s *server) panelAction(action, addr string) error {
	p := &s.panel
	switch action {
	case "start":
		base, e := panelURL(addr)
		if e != nil {
			return e
		}
		if p.Active {
			return errors.New("请先停用当前灯板")
		}
		*p = panelState{Active: true, Address: base, Message: "正在核对灯板状态", generation: p.generation + 1}
	case "stop":
		if !p.Active {
			return nil
		}
		p.Stopping = true
		p.Confirmed = false
		p.generation++
		p.Message = "正在熄灯"
	case "disconnect":
		if !p.Active || !p.Stopping {
			return errors.New("请先选择熄灯并停用")
		}
		p.generation++
		p.Active = false
		p.Stopping = false
		p.Confirmed = false
		p.Message = "已断开，未确认熄灯，请现场检查"
	default:
		return errors.New("无效操作")
	}
	s.signalPanel()
	return nil
}

func (s *server) runPanel(c *http.Client, done <-chan struct{}) {
	tick := time.NewTicker(2500 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-done:
			return
		case <-s.wake:
		case <-tick.C:
		}
		s.panelCycle(c)
	}
}

func (s *server) panelCycle(c *http.Client) {
	s.Lock()
	p := s.panel
	holding := s.status == "waiting"
	goal := s.goal
	if p.Stopping {
		goal = dark()
	}
	s.Unlock()
	if !p.Active {
		return
	}
	// Read before first write, on recovery and during idle monitoring.
	// A step change on a verified board can go straight to POST.
	write := !p.Confirmed && p.Groups != nil && (p.Stopping || !holding)
	var got frame
	var err error
	if !write {
		got, err = contact(c, p.Address, nil)
	}
	s.Lock()
	defer s.Unlock()
	current := &s.panel
	stale := func() bool {
		return current.generation != p.generation || (!p.Stopping && !reflect.DeepEqual(goal, s.goal))
	}
	if stale() {
		return
	}
	if err == nil && (write || !p.Confirmed || !reflect.DeepEqual(got, goal)) && (p.Stopping || s.status != "waiting") {
		current.Confirmed = false
		current.Message = "正在发送四格颜色"
		s.Unlock()
		got, err = contact(c, p.Address, goal)
		s.Lock()
		if stale() {
			return
		}
		if err == nil {
			current.Writes++
		}
	}
	if err != nil {
		current.Confirmed = false
		current.Groups = nil
		current.Message = err.Error() + " · 自动重试中"
		return
	}
	if got == nil { // A hold arrived before the first write. Keep the last read timestamp.
		return
	}
	current.Groups = got
	current.At = time.Now().Format("15:04:05")
	current.Confirmed = reflect.DeepEqual(got, goal)
	switch {
	case p.Stopping && current.Confirmed:
		current.Active = false
		current.Stopping = false
		current.Message = "已确认熄灯，自动控灯已停用"
	case s.status == "waiting" && !p.Stopping:
		current.Message = "识别暂停，保持灯光"
	case current.Confirmed:
		current.Message = "灯板回读与目标一致"
	default:
		current.Message = "回读与目标不符 · 自动重试中"
	}
}
