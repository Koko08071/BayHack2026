package main

import (
	"log"
	"net/http"
	"time"
)

// The Android USB tunnel must never give phone apps access to the local
// control panel, raw frames, pairing key, or hardware endpoints.
func (s *server) serveUSB(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/model":
	case "/display/19507D", "/display/plane", "/ws", "/light-status", "/models/Assembly.glb", "/models/Plane.glb", "/models/plane.glb", "/plane.js", "/three.min.js", "/favicon.ico":
		if r.Method != "GET" && r.Method != "HEAD" {
			http.Error(w, "read only", 405)
			return
		}
	default:
		http.NotFound(w, r)
		return
	}
	s.serve(w, r)
}
func (s *server) usbDisplay() {
	srv := http.Server{Addr: "127.0.0.1:18081", Handler: http.HandlerFunc(s.serveUSB), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 40 * time.Second}
	if err := srv.ListenAndServe(); err != nil {
		log.Println("USB display unavailable:", err)
	}
}
