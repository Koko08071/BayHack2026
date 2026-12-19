package main

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
)

// Store only confirmed queue state. Detecting a frame, a socket refresh, or
// losing the camera must not continuously write files or start devices.
func (s *server) saveProgress() {
	if s.checkpoint == "" {
		return
	}
	if s.queue == nil || s.queue.Phase == "done" {
		if err := os.Remove(s.checkpoint); err != nil && !os.IsNotExist(err) {
			log.Println("Clear progress:", err)
		}
		s.lastCheckpoint = ""
		return
	}
	raw, err := json.Marshal(struct {
		Step  int
		Queue *itemQueue
	}{s.step, s.queue})
	if err != nil {
		log.Println("Snapshot progress:", err)
		return
	}
	if string(raw) == s.lastCheckpoint {
		return
	}
	if err = replaceProgress(s.checkpoint, raw); err != nil {
		log.Println("Save progress:", err)
		return
	}
	s.lastCheckpoint = string(raw)
}

func replaceProgress(path string, raw []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".progress-*.tmp")
	if err != nil {
		return err
	}
	name := f.Name()
	defer os.Remove(name)
	if _, err = f.Write(raw); err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(name, path)
}

func (s *server) loadProgress() error {
	raw, err := os.ReadFile(s.checkpoint)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	var envelope struct {
		Step  int
		Queue *itemQueue
	}
	if len(raw) > 65536 || json.Unmarshal(raw, &envelope) != nil || envelope.Queue == nil || envelope.Queue.Phase == "done" {
		return fmt.Errorf("invalid saved queue")
	}
	return s.restoreQueue(raw)
}
