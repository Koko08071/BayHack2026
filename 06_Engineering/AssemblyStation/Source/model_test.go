package main

import (
	"bytes"
	"net/http/httptest"
	"os"
	"testing"
)

func TestLANProjection(t *testing.T) {
	s := newServer()
	if err := s.restoreQueue([]byte(`{"step":1,"queue":null,"status":"correct"}`)); err != nil || s.step != 1 || s.snap["animationId"] != "stick" || s.status != "correct" {
		t.Fatal("display snapshot was not restored", err)
	}
	model, err := os.ReadFile("../Workbench/Assembly.glb")
	if err != nil {
		t.Fatal(err)
	}
	request := func(method, path, remote, etag, span string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "http://"+mockLANHost(5)+":8000"+path, nil)
		req.RemoteAddr = remote + ":52222"
		if etag != "" {
			req.Header.Set("If-None-Match", etag)
		}
		if span != "" {
			req.Header.Set("Range", span)
		}
		res := httptest.NewRecorder()
		s.serve(res, req)
		return res
	}
	const route = "/models/Assembly.glb"
	phone := mockLANHost(15)
	for path, axis := range map[string]string{"/holo": "y", "/holo?flip=x": "x"} {
		location := request("GET", path, phone, "", "").Header().Get("Location")
		if location != "/display?clean=1&relay=1&holo="+axis {
			t.Fatal("bad reflector URL", location)
		}
	}
	page := request("GET", "/display?clean=1&relay=1", phone, "", "")
	if page.Code != 200 || !bytes.Contains(page.Body.Bytes(), []byte(route)) || bytes.Contains(page.Body.Bytes(), []byte("data:application/octet-stream;base64,")) {
		t.Error("phone should fetch the GLB separately")
	}
	file := request("GET", route, phone, "", "")
	if file.Code != 200 || !bytes.Equal(model, file.Body.Bytes()) || file.Header().Get("Content-Type") != "model/gltf-binary" {
		t.Fatalf("phone GLB mismatch, status %d", file.Code)
	}
	tag := file.Header().Get("ETag")
	if tag == "" || request("GET", route, phone, tag, "").Code != 304 {
		t.Error("cached model was not revalidated")
	}
	if got := request("HEAD", route, phone, "", ""); got.Code != 200 || got.Body.Len() != 0 {
		t.Error("invalid HEAD")
	}
	if got := request("GET", route, phone, "", "bytes=0-3"); got.Code != 206 || got.Body.String() != "glTF" {
		t.Error("bad model range")
	}
	if request("GET", route, "203.0.113.1", "", "").Code != 403 || request("GET", "/state", phone, "", "").Code != 403 || request("GET", "/models/unknown.glb", phone, "", "").Code != 403 || request("POST", route, phone, "", "").Code != 405 {
		t.Error("model access scope")
	}
}
