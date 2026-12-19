package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
)

// Isolated test network. All connections are redirected to httptest, never the LAN.
func mockLANHost(last byte) string { return net.IPv4(10, 0, 0, last).String() }

func boardHarness(t *testing.T) (*http.Client, func() frame) {
	var mu sync.Mutex
	current := dark()
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if r.Method == "POST" && r.URL.Path == "/api" {
			var f frame
			if r.Header.Get("Content-Type") != "application/json" || json.NewDecoder(r.Body).Decode(&f) != nil || !valid(f) {
				http.Error(w, "invalid", 400)
				return
			}
			current = f
		} else if r.URL.Path != "/api/state" || r.Method != "GET" {
			http.NotFound(w, r)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"ip": mockLANHost(50), "setup": false, "busy": false, "groups": [][]int{current["1"], current["2"], current["3"], current["4"]}})
	}))
	t.Cleanup(api.Close)
	return &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
		if addr != mockLANHost(50)+":80" {
			return nil, fmt.Errorf("unexpected endpoint")
		}
		return (&net.Dialer{}).DialContext(ctx, "tcp", api.Listener.Addr().String())
	}}}, func() frame { mu.Lock(); defer mu.Unlock(); return current }
}
func TestInventoryAndBoard(t *testing.T) {
	s := newServer()
	c, read := boardHarness(t)
	s.panelAction("start", mockLANHost(50))
	check := func(pattern string) {
		t.Helper()
		s.panelCycle(c)
		got := read()
		if !s.panel.Confirmed || !reflect.DeepEqual(got, s.goal) {
			t.Fatal("readback", s.panel)
		}
		for id, rgb := range got {
			want := []int{0, 0, 0}
			if strings.Contains(pattern, id) {
				want = []int{255, 180, 80}
			}
			if pattern == "red" {
				want = []int{255, 0, 0}
			}
			if !reflect.DeepEqual(rgb, want) {
				t.Fatal(pattern, got)
			}
		}
	}
	check("")
	s.updateLocations(inventory{"base": {1}, "cap": {4}})
	check("14")
	s.updateLocations(inventory{"base": {2}, "cap": {3}})
	check("23")
	s.updateLocations(inventory{"base": {2, 4}, "cap": {1}})
	check("1")
	s.change("incorrect")
	check("red")
	s.change("clear")
	check("1")
	s.updateLocations(inventory{"shell": {1}, "axle": {2}, "wheel": {3}, "dial": {4}, "keys": {1}, "stick": {2}})
	for _, target := range []string{"12", "2", "1", "3", "4", "1", "2", ""} {
		if !s.change("next") {
			t.Fatal("next")
		}
		check(target)
	}
	if s.snap["type"] != "completed" {
		t.Fatal(s.snap)
	}
	s.change("prev")
	check("2")
	s.change("waiting")
	check("2")
	s.panelAction("stop", "")
	checkOff := dark()
	s.panelCycle(c)
	if !reflect.DeepEqual(read(), checkOff) || s.panel.Active {
		t.Fatal("stop")
	}
}
func TestRejectStale(t *testing.T) {
	s := newServer()
	s.cam = cameraSession{Epoch: 7, Session: "cam"}
	s.vision.Mode = "camera"
	for _, test := range []struct {
		session                string
		seq, epoch, step, code int
		event                  string
	}{
		{"cam", 1, 7, 1, 200, "pick"}, {"cam", 2, 7, 1, 200, "wrong"}, {"cam", 3, 7, 1, 200, "clear"}, {"cam", 4, 7, 1, 200, "pass"},
		{"cam", 4, 7, 1, 409, "pass"}, {"cam", 4, 8, 2, 409, "pass"}, {"old", 5, 8, 2, 409, "pass"}, {"cam", 5, 8, 1, 409, "pass"},
	} {
		body := fmt.Sprintf(`{"session":%q,"seq":%d,"step":%d,"epoch":%d,"event":%q,"locations":{}}`, test.session, test.seq, test.step, test.epoch, test.event)
		req := httptest.NewRequest("POST", "http://127.0.0.1:8000/observe", strings.NewReader(body))
		req.Header.Set("Origin", "http://127.0.0.1:8000")
		req.Header.Set("X-Matter", "1")
		req.RemoteAddr = "127.0.0.1:1234"
		rec := httptest.NewRecorder()
		s.serve(rec, req)
		if rec.Code != test.code {
			t.Fatal(test, rec.Code)
		}
	}
	if s.step != 2 {
		t.Fatal("duplicate advance")
	}
}
func TestBrowser(t *testing.T) {
	if os.Getenv("MOCK_PANEL") != "1" {
		t.Skip("opt-in browser fixture")
	}
	s := newServer()
	c, _ := boardHarness(t)
	go s.runPanel(c, nil)
	go s.cameraWatch()
	fmt.Println("Test server")
	fmt.Println("PC console: http://127.0.0.1:8001/")
	t.Fatal(http.ListenAndServe("127.0.0.1:8001", http.HandlerFunc(s.serve)))
}

func TestReplayAndCorrections(t *testing.T) {
	s := newServer()
	m, e := mappingFrom(".")
	if e != nil {
		t.Fatal(e)
	}
	s.vision.mapping = m
	s.visionLine([]byte(`{"step":1,"seq":1,"result":"incorrect"}`))
	s.visionLine([]byte(`{"step":1,"seq":2,"result":"corrected","locations":{"axle":[4]}}`))
	if s.step != 2 || s.goal["4"][1] != 180 {
		t.Fatal(s.snap)
	}
	s.visionLine([]byte(`{"step":2,"seq":3,"result":"corrected","locations":{"axle":[1]}}`))
	if s.step != 2 || s.locations["axle"][0] != 4 {
		t.Fatal("invalid event changed inventory")
	}
	s.change("reset")
	if len(s.locations) != 0 {
		t.Fatal("stale slots")
	}
	s.change("1")
	s.vision = visionSession{mapping: m}
	b, e := os.ReadFile("replay.jsonl")
	if e != nil {
		t.Fatal(e)
	}
	for _, line := range strings.Split(string(b), "\n") {
		s.visionLine([]byte(line))
	}
	if s.step != 9 || s.vision.Accepted != 13 || s.vision.Ignored != 1 || !reflect.DeepEqual(s.goal, dark()) {
		t.Fatal(s.vision, s.snap)
	}
}

func TestLiveTail(t *testing.T) {
	p := t.TempDir() + "/vision.jsonl"
	f, e := os.Create(p)
	if e != nil {
		t.Fatal(e)
	}
	defer f.Close()
	f.WriteString("old\npartial")
	var c tailCursor
	if e := c.start(p); e != nil {
		t.Fatal(e)
	}
	var got []string
	poll := func() {
		if e := c.poll(p, func(b []byte) { got = append(got, string(b)) }); e != nil {
			t.Fatal(e)
		}
	}
	f.WriteString(" ignored\nnew")
	poll()
	if len(got) != 0 {
		t.Fatal(got)
	}
	f.WriteString(" line\n")
	poll()
	poll()
	if len(got) != 1 || got[0] != "new line" {
		t.Fatal(got)
	}
}
