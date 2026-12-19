// Offline orthographic z-buffer. Input meshes use assembled world coordinates
// and per-vertex normals from the GLB, with one material id per triangle.
package main

import (
	"bufio"
	"encoding/binary"
	"io"
	"math"
	"os"
	"sync"
)

const W = 160

type vertex struct{ X, Y, Z, Nx, Ny, Nz float32 }
type tri struct{ A, B, C, Mat uint32 }
type mesh struct {
	v []vertex
	f []tri
}

var meshes [9]mesh

type task struct {
	Mask      uint32
	Yaw, Tilt float32
}
type pt struct{ x, y, d, l float32 }

func render(t task, channels int) []byte {
	sa, ca := math.Sincos(float64(t.Yaw) * math.Pi / 180)
	sb, cb := math.Sincos(float64(t.Tilt) * math.Pi / 180)
	rot := func(x, y, z float32) (float32, float32, float32) {
		u := float32(ca)*x - float32(sa)*z
		v := float32(sa)*x + float32(ca)*z
		return u, float32(cb)*v - float32(sb)*y, float32(cb)*y + float32(sb)*v
	}
	var pts [9][]pt
	x0, y0, x1, y1 := float32(1e6), float32(1e6), float32(-1e6), float32(-1e6)
	for k, m := range meshes {
		if t.Mask&(1<<k) == 0 {
			continue
		}
		p := make([]pt, len(m.v))
		pts[k] = p
		for i, q := range m.v {
			x, y, d := rot(q.X, q.Y, q.Z)
			a, b, c := rot(q.Nx, q.Ny, q.Nz)
			l := max(float32(0), -.41*a-.51*b+.75*c)
			s := max(float32(0), -.22*a-.27*b+.937*c)
			s *= s
			s *= s
			s *= s
			s *= s
			s *= s
			p[i] = pt{x, y, d, min(float32(255), 106+93*l+88*s)}
			x0 = min(x0, x)
			y0 = min(y0, y)
			x1 = max(x1, x)
			y1 = max(y1, y)
		}
	}
	scale := float32(W-6) / max(x1-x0, y1-y0)
	out := make([]byte, W*W*channels)
	var depth [W * W]float32
	for k, p := range pts {
		if len(p) == 0 {
			continue
		}
		for i, v := range p {
			p[i].x = (v.x-(x1+x0)*.5)*scale + W/2
			p[i].y = (v.y-(y1+y0)*.5)*scale + W/2
		}
		for _, f := range meshes[k].f {
			a, b, c := p[f.A], p[f.B], p[f.C]
			x, y, u, v := b.x-a.x, b.y-a.y, c.x-a.x, c.y-a.y
			det := x*v - u*y
			if det > -0.00001 && det < 0.00001 {
				continue
			}
			lo, hi := int(min(a.x, b.x, c.x)+.99999), int(max(a.x, b.x, c.x))
			btm := int(max(a.y, b.y, c.y))
			for j := int(min(a.y, b.y, c.y) + .99999); j <= btm; j++ {
				dy := float32(j) - a.y
				for i := lo; i <= hi; i++ {
					dx := float32(i) - a.x
					h, g := (dx*v-u*dy)/det, (x*dy-dx*y)/det
					if h < 0 || g < 0 || h+g > 1 {
						continue
					}
					z := a.d + h*(b.d-a.d) + g*(c.d-a.d) + 1
					idx := j*W + i
					if z <= depth[idx] {
						continue
					}
					depth[idx] = z
					out[idx*channels] = byte(f.Mat + 1)
					out[idx*channels+1] = byte(a.l + h*(b.l-a.l) + g*(c.l-a.l))
					// Optional frontmost instance id for per-part visibility labels.
					if channels == 3 {
						out[idx*channels+2] = byte(k + 1)
					}
				}
			}
		}
	}
	return out
}
func main() {
	in := bufio.NewReader(os.Stdin)
	read := func(dest any) {
		if err := binary.Read(in, binary.LittleEndian, dest); err != nil {
			panic(err)
		}
	}
	for i := range meshes {
		var nv, nf uint32
		read(&nv)
		read(&nf)
		m := mesh{make([]vertex, nv), make([]tri, nf)}
		read(m.v)
		read(m.f)
		meshes[i] = m
	}
	f, err := os.Create(os.Args[1])
	if err != nil {
		panic(err)
	}
	defer f.Close()
	channels := 2
	if len(os.Args) > 2 && os.Args[2] == "--instances" {
		channels = 3
	}
	type job struct {
		i int
		t task
	}
	q := make(chan job, 16)
	var wg sync.WaitGroup
	for n := 0; n < 3; n++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range q {
				if _, e := f.WriteAt(render(j.t, channels), int64(j.i*W*W*channels)); e != nil {
					panic(e)
				}
			}
		}()
	}
	for i := 0; ; i++ {
		var t task
		err := binary.Read(in, binary.LittleEndian, &t)
		if err == io.EOF {
			break
		}
		if err != nil {
			panic(err)
		}
		q <- job{i, t}
	}
	close(q)
	wg.Wait()
}
