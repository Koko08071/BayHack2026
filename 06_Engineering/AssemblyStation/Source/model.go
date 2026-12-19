package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

// The offline phone bundle and the network endpoint share one GLB asset.
//
//go:embed mobile/src/models/controller.bin.gz
var compressedGLB []byte

var modelTag = fmt.Sprintf("%x", sha256.Sum256(compressedGLB))
var rawModel = sync.OnceValues(func() ([]byte, error) {
	r, err := gzip.NewReader(bytes.NewReader(compressedGLB))
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(r)
})

func serveAssembly(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "read only", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Cache-Control", "private, no-cache")
	w.Header().Set("Vary", "Accept-Encoding")
	w.Header().Set("Content-Type", "model/gltf-binary")
	var payload []byte
	// Range offsets always refer to the original uncompressed model.
	if r.Header.Get("Range") == "" {
		for _, coding := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
			if strings.EqualFold(strings.TrimSpace(coding), "gzip") {
				payload = compressedGLB
				w.Header().Set("Content-Encoding", "gzip")
				break
			}
		}
	}
	if payload == nil {
		var err error
		payload, err = rawModel()
		if err != nil {
			http.Error(w, "model unavailable", 500)
			return
		}
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%s-%d"`, modelTag, len(payload)))
	http.ServeContent(w, r, "Assembly.glb", time.Time{}, bytes.NewReader(payload))
}
