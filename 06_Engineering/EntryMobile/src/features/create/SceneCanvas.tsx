/**
 * 场景画布：把 SceneSpec 画成一段会呼吸的画面。
 *
 * 为什么用 Canvas 而不是生成图片：
 *  - 用户说一句话，画面要在 0.3 秒内变，只改被点名的元素；
 *  - 每一处都能对应到实物（两片圆盘、四颗彩键、中间连接处）；
 *  - 本地渲染，不等模型出图，路演现场也不怕断网。
 *
 * 性能约定：随机粒子一次性生成（数量变化才重建），帧内只做计算与绘制，
 * 不做大量对象分配；背景 / 光晕 / 星空都走离屏精灵与路径复用。
 */

import { useEffect, useRef } from 'react'
import type { SceneSpec } from '../../domain/types'
import './scene.css'

const TAU = Math.PI * 2
const TRANSITION_MS = 320
const MAX_DPR = 2
const HORIZON_RATIO = 0.68
const MAX_STARS = 220
const MAX_FLIES = 80

type Rgb = [number, number, number]

interface Star {
  x: number
  y: number
  size: number
  phase: number
  speed: number
}

interface Fly {
  x: number
  y: number
  phase: number
  speed: number
  drift: number
  size: number
}

interface Burst {
  active: boolean
  start: number
  x: number
  y: number
  seed: number
}

interface Paint {
  ctx: CanvasRenderingContext2D
  w: number
  h: number
  horizon: number
  cx: number
  cy: number
  r: number
  t: number
  spec: SceneSpec
  whiteGlow: HTMLCanvasElement
  warmGlow: HTMLCanvasElement
  accentGlow: HTMLCanvasElement
}

const PAVILION_X = [0.082, 0.222, 0.778, 0.918, 0.34, 0.66]
const TURNTABLE_RINGS = [0.84, 0.62, 0.4, 0.2]
const BRIDGE_PIERS = [0.18, 0.82]

/* ---------------- 颜色与随机数 ---------------- */

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function hexToRgb(hex: string): Rgb {
  const value = hex.charAt(0) === '#' ? hex.slice(1) : hex
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0]
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`
}

function mix(from: string, to: string, amount: number): string {
  const a = hexToRgb(from)
  const b = hexToRgb(to)
  const k = clamp(amount, 0, 1)
  const part = (x: number): string => Math.round(x).toString(16).padStart(2, '0')
  return (
    '#' +
    part(a[0] + (b[0] - a[0]) * k) +
    part(a[1] + (b[1] - a[1]) * k) +
    part(a[2] + (b[2] - a[2]) * k)
  )
}

function fract(value: number): number {
  return value - Math.floor(value)
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 预生成一个柔和光点，绘制时只做 drawImage，不再每帧建渐变 */
function makeGlow(color: string): HTMLCanvasElement {
  const size = 64
  const sprite = document.createElement('canvas')
  sprite.width = size
  sprite.height = size
  const ctx = sprite.getContext('2d')
  if (!ctx) return sprite
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grad.addColorStop(0, rgba(color, 0.95))
  grad.addColorStop(0.32, rgba(color, 0.42))
  grad.addColorStop(0.68, rgba(color, 0.12))
  grad.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  return sprite
}

function makeStars(count: number): Star[] {
  const random = mulberry32(0x51a7c0de)
  const stars: Star[] = []
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: random(),
      y: random() * 0.58,
      size: 0.8 + random() * 1.5,
      phase: random() * TAU,
      speed: 0.5 + random() * 1.6,
    })
  }
  return stars
}

function makeFlies(count: number): Fly[] {
  const random = mulberry32(0x7a1c3f05)
  const flies: Fly[] = []
  for (let i = 0; i < count; i += 1) {
    flies.push({
      x: 0.06 + random() * 0.88,
      y: 0.42 + random() * 0.46,
      phase: random() * TAU,
      speed: 0.4 + random() * 1.1,
      drift: 0.012 + random() * 0.05,
      size: random(),
    })
  }
  return flies
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

/* ---------------- 各层绘制 ---------------- */

function paintSky(p: Paint): void {
  const { ctx, spec, w, h, horizon } = p
  ctx.fillStyle = '#04050a'
  ctx.fillRect(0, 0, w, h)

  const sky = ctx.createLinearGradient(0, 0, 0, horizon + h * 0.04)
  sky.addColorStop(0, spec.sky[0])
  sky.addColorStop(0.55, mix(spec.sky[0], spec.sky[1], 0.55))
  sky.addColorStop(1, spec.sky[1])
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, horizon + h * 0.04)

  if (spec.time === 'day') {
    const cool = ctx.createLinearGradient(0, 0, 0, horizon)
    cool.addColorStop(0, 'rgba(56,96,140,0.16)')
    cool.addColorStop(0.55, 'rgba(90,140,170,0.05)')
    cool.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = cool
    ctx.fillRect(0, 0, w, horizon)
  }

  const hazeTop = horizon - h * 0.15
  const haze = ctx.createLinearGradient(0, hazeTop, 0, horizon + h * 0.02)
  haze.addColorStop(0, rgba(spec.warm, 0))
  haze.addColorStop(0.72, rgba(spec.warm, spec.time === 'night' ? 0.05 : 0.05))
  haze.addColorStop(1, rgba(spec.warm, 0))
  ctx.fillStyle = haze
  ctx.fillRect(0, hazeTop, w, h * 0.17)
}

function paintStars(p: Paint, stars: Star[], buckets: Uint8Array): void {
  if (stars.length === 0 || p.spec.time === 'day') return
  const { ctx, w, h, t } = p
  for (let i = 0; i < stars.length; i += 1) {
    const star = stars[i]
    const value = 0.5 + 0.5 * Math.sin(t * star.speed + star.phase)
    buckets[i] = value < 0.3 ? 0 : value < 0.55 ? 1 : value < 0.8 ? 2 : 3
  }
  for (let band = 0; band < 4; band += 1) {
    ctx.fillStyle = `rgba(228,238,255,${0.16 + band * 0.17})`
    for (let i = 0; i < stars.length; i += 1) {
      if (buckets[i] !== band) continue
      const star = stars[i]
      const size = star.size * (0.72 + band * 0.13)
      ctx.fillRect(star.x * w, star.y * h, size, size)
    }
  }
}

function paintCelestial(p: Paint): void {
  const { ctx, spec, w, h } = p
  const x = w * 0.8
  const y = h * 0.15
  const r = Math.min(w, h) * (spec.time === 'day' ? 0.07 : 0.058)
  if (spec.time === 'night') {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.5
    ctx.drawImage(p.whiteGlow, x - r * 5, y - r * 5, r * 10, r * 10)
    ctx.restore()
    ctx.fillStyle = 'rgba(246,242,228,0.94)'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
    ctx.fillStyle = 'rgba(222,218,203,0.34)'
    ctx.beginPath()
    ctx.arc(x - r * 0.3, y + r * 0.22, r * 0.17, 0, TAU)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + r * 0.28, y - r * 0.3, r * 0.1, 0, TAU)
    ctx.fill()
    return
  }
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = 0.5
  ctx.drawImage(p.warmGlow, x - r * 5, y - r * 5, r * 10, r * 10)
  ctx.globalAlpha = 0.3
  ctx.drawImage(p.whiteGlow, x - r * 2.8, y - r * 2.8, r * 5.6, r * 5.6)
  ctx.restore()
  ctx.fillStyle = 'rgba(255,251,238,0.98)'
  ctx.beginPath()
  ctx.arc(x, y, r * 0.92, 0, TAU)
  ctx.fill()
}

function paintRidge(p: Paint): void {
  const { ctx, spec, w, h, horizon } = p
  const day = spec.time === 'day'
  const far = mix(spec.sky[1], '#05070d', day ? 0.52 : 0.42)
  ctx.fillStyle = rgba(far, day ? 0.9 : 0.85)
  ctx.beginPath()
  ctx.moveTo(0, horizon)
  for (let i = 0; i <= 18; i += 1) {
    const x = (i / 18) * w
    const k = fract(Math.sin(i * 12.9898 + 4.2) * 43758.5453)
    const y = horizon - h * (0.012 + k * 0.028 + 0.01 * Math.sin(i * 0.9 + 1.3))
    ctx.lineTo(x, y)
  }
  ctx.lineTo(w, horizon)
  ctx.closePath()
  ctx.fill()

  const near = mix(spec.sky[1], '#020307', day ? 0.85 : 0.72)
  ctx.fillStyle = rgba(near, day ? 0.92 : 0.94)
  ctx.beginPath()
  const trees = 30
  for (let i = 0; i < trees; i += 1) {
    const x = (i / trees) * w
    const k = fract(Math.sin(i * 78.233 + 1.7) * 43758.5453)
    const top = h * (0.011 + k * 0.026)
    const half = (w / trees) * (0.16 + k * 0.2)
    ctx.moveTo(x - half, horizon)
    ctx.lineTo(x, horizon - top)
    ctx.lineTo(x + half, horizon)
  }
  ctx.fill()
}

function paintPavilions(p: Paint): void {
  const { ctx, spec, w, h, horizon, t } = p
  if (!spec.pavilions.show || spec.pavilions.colors.length === 0) return
  const colors = spec.pavilions.colors
  const count = Math.min(colors.length, PAVILION_X.length)
  const width = Math.max(27, Math.min(w * 0.098, 48))
  const glow = spec.pavilions.glow
  const day = spec.time === 'day'
  const baseY = horizon + h * 0.012
  const bodyH = width * 0.86
  const roofH = width * 0.54
  for (let i = 0; i < count; i += 1) {
    const px = PAVILION_X[i] * w
    const color = colors[i % colors.length]
    const breath = 0.72 + 0.28 * Math.sin(t * 1.4 + i * 1.2)
    const topY = baseY - bodyH

    ctx.fillStyle = 'rgba(8,10,14,0.85)'
    ctx.beginPath()
    ctx.ellipse(px, baseY + 1, width * 0.62, width * 0.08, 0, 0, TAU)
    ctx.fill()

    ctx.fillStyle = day ? 'rgba(42,47,54,0.96)' : 'rgba(11,13,18,0.94)'
    ctx.fillRect(px - width * 0.36, topY, width * 0.72, bodyH + roofH * 0.08)

    // 两根柱子
    ctx.strokeStyle = rgba(mix(color, '#f4f4f6', 0.18), 0.38)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(px - width * 0.31, topY + bodyH * 0.16)
    ctx.lineTo(px - width * 0.31, baseY)
    ctx.moveTo(px + width * 0.31, topY + bodyH * 0.16)
    ctx.lineTo(px + width * 0.31, baseY)
    ctx.stroke()

    // 两扇暖窗 + 门廊微光
    const winW = width * 0.17
    const winH = bodyH * 0.3
    const winY = topY + bodyH * 0.3
    ctx.fillStyle = rgba(spec.warm, day ? 0.2 + glow * 0.32 * breath : 0.3 + glow * 0.55 * breath)
    ctx.fillRect(px - width * 0.24, winY, winW, winH)
    ctx.fillRect(px + width * 0.07, winY, winW, winH)
    ctx.fillStyle = rgba(spec.warm, day ? 0.05 + glow * 0.08 * breath : 0.08 + glow * 0.14 * breath)
    ctx.fillRect(px - width * 0.3, topY + bodyH * 0.6, width * 0.6, bodyH * 0.32)

    // 屋顶：外檐 + 内檐，做出厚度
    const roof = ctx.createLinearGradient(0, topY - roofH * 0.7, 0, topY + roofH * 0.12)
    roof.addColorStop(0, rgba(color, 0.95))
    roof.addColorStop(1, rgba(mix(color, day ? '#eef2f6' : '#0a0d14', day ? 0.14 : 0.62), 0.95))
    ctx.save()
    ctx.shadowColor = rgba(color, 0.4)
    ctx.shadowBlur = day ? 2 + glow * 6 : 4 + glow * 13
    ctx.fillStyle = roof
    ctx.beginPath()
    ctx.moveTo(px - width * 0.66, topY + roofH * 0.1)
    ctx.quadraticCurveTo(px - width * 0.34, topY - roofH * 0.3, px, topY - roofH * 0.78)
    ctx.quadraticCurveTo(px + width * 0.34, topY - roofH * 0.3, px + width * 0.66, topY + roofH * 0.1)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    ctx.strokeStyle = rgba(color, day ? 0.88 : 0.72)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(px - width * 0.66, topY + roofH * 0.1)
    ctx.quadraticCurveTo(px - width * 0.34, topY - roofH * 0.3, px, topY - roofH * 0.78)
    ctx.quadraticCurveTo(px + width * 0.34, topY - roofH * 0.3, px + width * 0.66, topY + roofH * 0.1)
    ctx.stroke()
    ctx.strokeStyle = rgba(mix(color, '#ffffff', 0.25), 0.5)
    ctx.beginPath()
    ctx.moveTo(px - width * 0.52, topY + roofH * 0.02)
    ctx.lineTo(px + width * 0.52, topY + roofH * 0.02)
    ctx.stroke()

    // 屋檐尖上的小灯
    ctx.fillStyle = rgba(spec.warm, day ? 0.18 + glow * 0.2 * breath : 0.4 + glow * 0.5 * breath)
    ctx.beginPath()
    ctx.arc(px, topY - roofH * 0.82, Math.max(1, width * 0.026), 0, TAU)
    ctx.fill()

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = day ? 0.08 + glow * 0.14 : 0.18 + glow * 0.32
    ctx.drawImage(p.warmGlow, px - width * 0.78, topY + roofH * 0.02, width * 1.56, width * 1.56)
    ctx.restore()
  }
}

function paintFerris(p: Paint): void {
  const { ctx, spec, cx, cy, r, t } = p
  if (!spec.ferris.show) return
  const ferris = spec.ferris
  const glow = ferris.glow
  const day = spec.time === 'day'
  const rim = day ? mix(spec.accent, '#274d55', 0.55) : spec.accent
  const lx = cx - r * 0.94
  const rx = cx + r * 0.94
  const angle = t * ferris.speed * 0.24

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = day ? 0.03 + glow * 0.06 : 0.07 + glow * 0.13
  ctx.drawImage(p.accentGlow, cx - r * 2.4, cy - r * 2.4, r * 4.8, r * 4.8)
  ctx.restore()

  ctx.save()
  ctx.shadowColor = rgba(rim, day ? 0.42 + glow * 0.24 : 0.4 + glow * 0.3)
  ctx.shadowBlur = day ? 2 + glow * 6 : 5 + glow * 14
  ctx.strokeStyle = rgba(rim, day ? 0.52 + glow * 0.3 : 0.2 + glow * 0.3)
  ctx.lineWidth = day ? Math.max(1.2, r * 0.018) : Math.max(1, r * 0.015)
  ctx.beginPath()
  for (let i = 0; i < 2; i += 1) {
    const hub = i === 0 ? lx : rx
    ctx.moveTo(hub + r, cy)
    ctx.arc(hub, cy, r, 0, TAU)
  }
  for (let i = 0; i < 10; i += 1) {
    const a = angle + (i * TAU) / 10
    const c = Math.cos(a)
    const s = Math.sin(a)
    for (let hb = 0; hb < 2; hb += 1) {
      const hub = hb === 0 ? lx : rx
      ctx.moveTo(hub + c * r * 0.1, cy + s * r * 0.1)
      ctx.lineTo(hub + c * r * 0.96, cy + s * r * 0.96)
    }
  }
  ctx.stroke()
  ctx.restore()

  ctx.strokeStyle = rgba(rim, day ? 0.3 + glow * 0.22 : 0.11 + glow * 0.18)
  ctx.lineWidth = 0.9
  ctx.beginPath()
  for (let i = 0; i < 2; i += 1) {
    const hub = i === 0 ? lx : rx
    ctx.moveTo(hub + r * 0.74, cy)
    ctx.arc(hub, cy, r * 0.74, 0, TAU)
  }
  ctx.stroke()

  // 环上的轮廓灯：一眼能认出这是「会被点亮的游乐园」
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const rimSize = Math.max(3.4, r * 0.07)
  for (let i = 0; i < 2; i += 1) {
    const hub = i === 0 ? lx : rx
    for (let k = 0; k < 24; k += 1) {
      const a = angle * 0.4 + (k * TAU) / 24
      const px = hub + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      ctx.globalAlpha = day ? 0.08 + glow * 0.14 : 0.18 + glow * 0.34
      ctx.drawImage(p.accentGlow, px - rimSize, py - rimSize, rimSize * 2, rimSize * 2)
    }
  }
  ctx.restore()

  const cabins = Math.max(3, Math.min(16, Math.round(ferris.cabins)))
  const cabW = Math.max(4, r * 0.088)
  const cabH = cabW * 1.35
  for (let i = 0; i < 2; i += 1) {
    const hub = i === 0 ? lx : rx
    ctx.fillStyle = rgba(spec.warm, day ? 0.72 + glow * 0.2 : 0.55 + glow * 0.4)
    ctx.beginPath()
    ctx.arc(hub, cy, Math.max(1.6, r * 0.05), 0, TAU)
    ctx.fill()
    for (let c = 0; c < cabins; c += 1) {
      const a = angle + (c * TAU) / cabins
      const px = hub + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      ctx.strokeStyle = 'rgba(208,218,230,0.22)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px, py + cabH * 0.34)
      ctx.stroke()

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = day ? 0.08 + glow * 0.14 : 0.2 + glow * 0.34
      ctx.drawImage(p.warmGlow, px - cabW * 1.2, py + cabH * 0.05, cabW * 2.4, cabW * 2.4)
      ctx.restore()

      ctx.fillStyle = day
        ? rgba(mix(spec.warm, '#fff8ea', 0.32), 0.9)
        : rgba(spec.warm, 0.55 + glow * 0.32)
      roundRectPath(ctx, px - cabW / 2, py + cabH * 0.3, cabW, cabH, cabW * 0.3)
      ctx.fill()
      ctx.strokeStyle = rgba(rim, day ? 0.55 : 0.35)
      ctx.lineWidth = 0.8
      ctx.stroke()
    }
  }
}

function paintTurntable(p: Paint): void {
  const { ctx, spec, cx, cy, r, t } = p
  if (!spec.ferris.show) return
  const glow = spec.ferris.glow
  const day = spec.time === 'day'
  const rad = r * 0.92
  const lx = cx - r * 0.82
  const rx = cx + r * 0.82
  const angle = t * (0.18 + spec.ferris.speed * 0.55)

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 2; i += 1) {
    const hub = i === 0 ? lx : rx
    const beam = ctx.createLinearGradient(0, cy - rad * 2.4, 0, cy + rad * 0.5)
    beam.addColorStop(0, rgba(spec.accent, 0))
    beam.addColorStop(0.55, rgba(spec.accent, (0.03 + glow * 0.05) * (day ? 0.45 : 1)))
    beam.addColorStop(1, rgba(spec.accent, (0.09 + glow * 0.08) * (day ? 0.4 : 1)))
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(hub - rad * 0.05, cy + rad * 0.2)
    ctx.lineTo(hub - rad * 0.5, cy - rad * 2.4)
    ctx.lineTo(hub + rad * 0.5, cy - rad * 2.4)
    ctx.lineTo(hub + rad * 0.05, cy + rad * 0.2)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  for (let i = 0; i < 2; i += 1) {
    const hub = i === 0 ? lx : rx
    ctx.fillStyle = day ? 'rgba(28,36,48,0.96)' : 'rgba(7,9,14,0.95)'
    ctx.beginPath()
    ctx.arc(hub, cy, rad, 0, TAU)
    ctx.fill()

    ctx.save()
    ctx.shadowColor = rgba(spec.accent, 0.7)
    ctx.shadowBlur = day ? 3 + glow * 8 : 8 + glow * 20
    ctx.strokeStyle = rgba(spec.accent, day ? 0.45 + glow * 0.3 : 0.3 + glow * 0.4)
    ctx.lineWidth = Math.max(1.2, rad * 0.03)
    ctx.beginPath()
    ctx.arc(hub, cy, rad * 0.97, 0, TAU)
    ctx.stroke()
    ctx.restore()

    for (let ri = 0; ri < TURNTABLE_RINGS.length; ri += 1) {
      ctx.strokeStyle = rgba(spec.accent, day ? 0.18 + glow * 0.2 : 0.1 + glow * 0.16)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(hub, cy, rad * TURNTABLE_RINGS[ri], 0, TAU)
      ctx.stroke()
    }

    ctx.save()
    ctx.translate(hub, cy)
    ctx.rotate(angle)
    ctx.strokeStyle = rgba(spec.accent, day ? 0.14 + glow * 0.14 : 0.08 + glow * 0.14)
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let g = 0; g < 12; g += 1) {
      const a = (g / 12) * TAU
      ctx.moveTo(Math.cos(a) * rad * 0.3, Math.sin(a) * rad * 0.3)
      ctx.lineTo(Math.cos(a) * rad * 0.9, Math.sin(a) * rad * 0.9)
    }
    ctx.stroke()
    ctx.strokeStyle = day ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.12)'
    ctx.lineWidth = Math.max(1, rad * 0.02)
    ctx.beginPath()
    ctx.arc(0, 0, rad * 0.72, -2.5, -1.7)
    ctx.stroke()
    ctx.restore()

    ctx.fillStyle = rgba(spec.accent, day ? 0.9 : 0.82)
    ctx.beginPath()
    ctx.arc(hub, cy, Math.max(2, rad * 0.1), 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#080a10'
    ctx.beginPath()
    ctx.arc(hub, cy, Math.max(1, rad * 0.042), 0, TAU)
    ctx.fill()
  }

  ctx.save()
  ctx.lineCap = 'round'
  for (let side = -1; side <= 1; side += 2) {
    const hub = side < 0 ? lx : rx
    const px = hub + side * rad * 1.02
    const py = cy - rad * 0.72
    const tx = hub + side * rad * 0.18
    const ty = cy - rad * 0.08
    ctx.strokeStyle = day ? 'rgba(56,66,80,0.72)' : 'rgba(214,222,232,0.5)'
    ctx.lineWidth = Math.max(1.6, rad * 0.03)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(tx, ty)
    ctx.stroke()
    ctx.fillStyle = day ? 'rgba(56,66,80,0.8)' : 'rgba(214,222,232,0.72)'
    ctx.beginPath()
    ctx.arc(px, py, Math.max(2, rad * 0.06), 0, TAU)
    ctx.fill()
    ctx.fillStyle = rgba(spec.warm, day ? 0.6 : 0.8)
    ctx.beginPath()
    ctx.arc(tx, ty, Math.max(1.4, rad * 0.026), 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}

function paintBridge(p: Paint): void {
  const { ctx, spec, w, h, cx, cy, r, t, horizon } = p
  if (!spec.bridge.show) return
  const day = spec.time === 'day'
  const half = Math.min(r * 1.86, w * 0.46)
  const x0 = cx - half
  const span = half * 2
  const baseY = cy + r * 1.06
  const arch = r * 0.3
  const thickness = Math.max(4, r * 0.11)
  const deckY = (x: number): number =>
    baseY - Math.sin(Math.PI * clamp((x - x0) / span, 0, 1)) * arch

  ctx.strokeStyle = day ? 'rgba(80,86,94,0.32)' : 'rgba(145,150,160,0.16)'
  ctx.lineWidth = Math.max(2, r * 0.05)
  ctx.beginPath()
  for (let i = 0; i < BRIDGE_PIERS.length; i += 1) {
    const px = x0 + span * BRIDGE_PIERS[i]
    ctx.moveTo(px, deckY(px) + thickness)
    ctx.lineTo(px, horizon + h * 0.01)
  }
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(x0, deckY(x0))
  for (let i = 1; i <= 28; i += 1) {
    const px = x0 + (span * i) / 28
    ctx.lineTo(px, deckY(px))
  }
  for (let i = 28; i >= 0; i -= 1) {
    const px = x0 + (span * i) / 28
    ctx.lineTo(px, deckY(px) + thickness)
  }
  ctx.closePath()
  const body = ctx.createLinearGradient(0, baseY - arch, 0, baseY + thickness)
  if (day) {
    body.addColorStop(0, 'rgba(124,110,90,0.94)')
    body.addColorStop(1, 'rgba(54,52,50,0.98)')
  } else {
    body.addColorStop(0, rgba(spec.warm, 0.1 + spec.bridge.warmth * 0.14))
    body.addColorStop(1, 'rgba(12,14,20,0.96)')
  }
  ctx.fillStyle = body
  ctx.fill()

  ctx.strokeStyle = rgba(spec.warm, day ? 0.24 + spec.bridge.warmth * 0.22 : 0.3 + spec.bridge.warmth * 0.42)
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(x0, deckY(x0))
  for (let i = 1; i <= 28; i += 1) {
    const px = x0 + (span * i) / 28
    ctx.lineTo(px, deckY(px))
  }
  ctx.stroke()

  const lamps = Math.min(40, Math.max(0, Math.round(spec.bridge.lights)))
  if (lamps > 0) {
    const wireY = (x: number): number => deckY(x) - Math.max(4, r * 0.09)
    ctx.strokeStyle = rgba(spec.warm, (0.12 + spec.bridge.warmth * 0.12) * (day ? 0.45 : 1))
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x0 + span * 0.02, wireY(x0 + span * 0.02))
    for (let i = 1; i <= 24; i += 1) {
      const px = x0 + span * (0.02 + (0.96 * i) / 24)
      ctx.lineTo(px, wireY(px))
    }
    ctx.stroke()

    const glowSize = Math.max(8, r * 0.27)
    for (let i = 0; i < lamps; i += 1) {
      const px = x0 + span * (0.04 + (0.92 * i) / Math.max(1, lamps - 1))
      const py = wireY(px)
      const breath = 0.68 + 0.32 * Math.sin(t * 1.9 + i * 0.62)
      const strength = spec.bridge.warmth * breath
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = (0.32 + 0.5 * strength) * (day ? 0.35 : 1)
      ctx.drawImage(p.warmGlow, px - glowSize / 2, py - glowSize / 2, glowSize, glowSize)
      ctx.restore()
      ctx.fillStyle = rgba('#fff3dc', (0.32 + 0.6 * strength) * (day ? 0.3 : 1))
      ctx.beginPath()
      ctx.arc(px, py, Math.max(0.9, r * 0.014), 0, TAU)
      ctx.fill()
    }
  }

  ctx.strokeStyle = day ? 'rgba(90,96,104,0.5)' : 'rgba(150,156,168,0.32)'
  ctx.lineWidth = 1.4
  for (let i = 0; i < 2; i += 1) {
    const px = i === 0 ? x0 : x0 + span
    const py = deckY(px)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px, py - r * 0.2)
    ctx.stroke()
    ctx.fillStyle = rgba(spec.warm, day ? 0.3 + spec.bridge.warmth * 0.2 : 0.5 + spec.bridge.warmth * 0.4)
    ctx.beginPath()
    ctx.arc(px, py - r * 0.22, 1.6, 0, TAU)
    ctx.fill()
  }
}

function paintFireflies(p: Paint, flies: Fly[]): void {
  if (flies.length === 0 || p.spec.time === 'day') return
  const { ctx, w, h, t } = p
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = 'rgba(255,240,205,0.86)'
  for (let i = 0; i < flies.length; i += 1) {
    const fly = flies[i]
    const x = (fly.x + Math.sin(t * fly.speed * 0.55 + fly.phase) * fly.drift) * w
    const y = (fly.y + Math.cos(t * fly.speed * 0.43 + fly.phase * 1.4) * fly.drift * 0.7) * h
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (0.8 + fly.speed) + fly.phase * 2.1))
    const size = (8 + fly.size * 14) * (0.8 + pulse * 0.4)
    ctx.globalAlpha = 0.36 + pulse * 0.64
    ctx.drawImage(p.warmGlow, x - size / 2, y - size / 2, size, size)
    if (pulse > 0.6) ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6)
  }
  ctx.restore()
}

function paintFireworks(p: Paint, bursts: Burst[], clock: number): void {
  const { ctx, spec, w, h } = p
  if (spec.time === 'day') {
    for (let i = 0; i < bursts.length; i += 1) bursts[i].active = false
    return
  }
  if (!spec.particles.fireworks) {
    for (let i = 0; i < bursts.length; i += 1) bursts[i].active = false
    return
  }
  let newest = -1
  for (let i = 0; i < bursts.length; i += 1) {
    if (bursts[i].active && bursts[i].start > newest) newest = bursts[i].start
  }
  if (newest < 0 || clock - newest > 2.2) {
    let burst = bursts[0]
    for (let i = 0; i < bursts.length; i += 1) {
      if (!bursts[i].active) {
        burst = bursts[i]
        break
      }
    }
    burst.active = true
    burst.start = clock
    burst.seed += 1
    burst.x = 0.2 + fract(Math.sin(burst.seed * 12.9898) * 43758.5453) * 0.6
    burst.y = 0.1 + fract(Math.sin(burst.seed * 78.233) * 43758.5453) * 0.24
  }

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < bursts.length; i += 1) {
    const burst = bursts[i]
    if (!burst.active) continue
    const age = (clock - burst.start) / 1.7
    if (age >= 1) {
      burst.active = false
      continue
    }
    const bx = burst.x * w
    const by = burst.y * h
    const fade = Math.pow(1 - age, 1.6)
    const spread = Math.min(w, h) * (0.04 + 0.17 * (1 - (1 - age) * (1 - age)))
    if (age < 0.28) {
      const flash = 8 + 24 * (1 - age / 0.28)
      ctx.globalAlpha = (1 - age / 0.28) * 0.65
      ctx.drawImage(p.whiteGlow, bx - flash, by - flash, flash * 2, flash * 2)
    }
    ctx.strokeStyle = rgba(spec.warm, fade * 0.3)
    ctx.lineWidth = 1
    for (let k = 0; k < 22; k += 1) {
      const angle = (k / 22) * TAU + fract(Math.sin(burst.seed * 5.71 + k * 13.7) * 43758.5453) * 0.16
      const dist =
        spread * (0.55 + 0.45 * fract(Math.sin(burst.seed * 3.3 + k * 7.7) * 43758.5453))
      const px = bx + Math.cos(angle) * dist
      const py = by + Math.sin(angle) * dist + age * age * dist * 0.22
      const tail = dist * 0.7
      const tx = bx + Math.cos(angle) * tail
      const ty = by + Math.sin(angle) * tail + age * age * tail * 0.22
      if (fade > 0.25) {
        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(px, py)
        ctx.stroke()
      }
      const size =
        (1.8 + 2.6 * (1 - age)) * (0.7 + 0.6 * fract(Math.sin(k * 2.3 + burst.seed) * 43758.5453))
      ctx.globalAlpha = fade * 0.9
      ctx.drawImage(k % 5 === 0 ? p.warmGlow : p.whiteGlow, px - size, py - size, size * 2, size * 2)
    }
  }
  ctx.restore()
}

function paintFog(p: Paint): void {
  const { ctx, spec, w, h, horizon, t } = p
  const fog = spec.fog
  if (fog <= 0.02) return
  const day = spec.time === 'day'
  const top = horizon - h * 0.22
  const fogColor = mix(spec.sky[1], day ? '#f3f7f8' : '#cdd7e2', 0.5)
  const grad = ctx.createLinearGradient(0, top, 0, h)
  grad.addColorStop(0, rgba(fogColor, 0))
  grad.addColorStop(0.45, rgba(fogColor, (day ? 0.06 : 0.1) * fog))
  grad.addColorStop(1, rgba(fogColor, (day ? 0.16 : 0.3) * fog))
  ctx.fillStyle = grad
  ctx.fillRect(0, top, w, h - top)

  ctx.save()
  ctx.globalAlpha = (day ? 0.028 : 0.05) * fog
  for (let i = 0; i < 3; i += 1) {
    const px = w * (0.18 + 0.32 * i) + Math.sin(t * 0.08 + i * 2) * w * 0.08
    const py = h * (0.7 + i * 0.07)
    ctx.drawImage(p.whiteGlow, px - w * 0.4, py - h * 0.12, w * 0.8, h * 0.24)
  }
  ctx.restore()
}

function paintGrade(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vignette: CanvasGradient | null,
  day: boolean,
): void {
  const warmTint = ctx.createLinearGradient(0, h * 0.45, 0, h)
  warmTint.addColorStop(0, 'rgba(255,180,110,0)')
  warmTint.addColorStop(1, day ? 'rgba(255,205,160,0.025)' : 'rgba(255,170,100,0.045)')
  ctx.fillStyle = warmTint
  ctx.fillRect(0, h * 0.45, w, h * 0.55)

  const top = ctx.createLinearGradient(0, 0, 0, h * 0.18)
  top.addColorStop(0, day ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.34)')
  top.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, 0, w, h * 0.18)

  const bottom = ctx.createLinearGradient(0, h * 0.84, 0, h)
  bottom.addColorStop(0, 'rgba(0,0,0,0)')
  bottom.addColorStop(1, day ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.3)')
  ctx.fillStyle = bottom
  ctx.fillRect(0, h * 0.84, w, h * 0.16)

  if (vignette) {
    ctx.save()
    ctx.globalAlpha = day ? 0.55 : 1
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}

/* ---------------- 引擎 ---------------- */

interface Engine {
  start: () => void
  dispose: () => void
  invalidate: () => void
}

function createEngine(
  canvas: HTMLCanvasElement,
  wrap: HTMLElement,
  ctx: CanvasRenderingContext2D,
  getSpec: () => SceneSpec,
): Engine | null {
  const scratch = document.createElement('canvas')
  const scratchCtx = scratch.getContext('2d')
  const previous = document.createElement('canvas')
  const previousCtx = previous.getContext('2d')
  if (!scratchCtx || !previousCtx) return null
  const sctx: CanvasRenderingContext2D = scratchCtx
  const pctx: CanvasRenderingContext2D = previousCtx

  const whiteGlow = makeGlow('#eef4ff')
  let warmGlow = makeGlow('#ffb86b')
  let accentGlow = makeGlow('#6fd3c7')
  let warmHex = '#ffb86b'
  let accentHex = '#6fd3c7'

  const buckets = new Uint8Array(MAX_STARS)
  const bursts: Burst[] = []
  for (let i = 0; i < 4; i += 1) bursts.push({ active: false, start: 0, x: 0.5, y: 0.24, seed: i })

  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  let reduced = media.matches
  let raf = 0
  let running = false
  let started = false
  let cssW = 0
  let cssH = 0
  let dpr = 1
  let fadeAt = 0
  let stars: Star[] = []
  let flies: Fly[] = []
  let starCount = -1
  let flyCount = -1
  let vignette: CanvasGradient | null = null

  const paint: Paint = {
    ctx,
    w: 0,
    h: 0,
    horizon: 0,
    cx: 0,
    cy: 0,
    r: 0,
    t: 0,
    spec: getSpec(),
    whiteGlow,
    warmGlow,
    accentGlow,
  }

  function resize(): boolean {
    const rect = wrap.getBoundingClientRect()
    const width = Math.round(rect.width)
    const height = Math.round(rect.height)
    if (width < 2 || height < 2) return false
    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    if (width === cssW && height === cssH && nextDpr === dpr) return false
    cssW = width
    cssH = height
    dpr = nextDpr
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    scratch.width = canvas.width
    scratch.height = Math.max(1, Math.round(height * (1 - HORIZON_RATIO) * dpr))
    previous.width = canvas.width
    previous.height = canvas.height
    fadeAt = 0
    vignette = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      Math.min(width, height) * 0.16,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    )
    vignette.addColorStop(0, 'rgba(0,0,0,0)')
    vignette.addColorStop(0.55, 'rgba(0,0,0,0.1)')
    vignette.addColorStop(1, 'rgba(0,0,0,0.52)')
    return true
  }

  function paintWater(): void {
    const spec = paint.spec
    const w = cssW
    const h = cssH
    const horizon = paint.horizon
    const bandH = h - horizon
    const day = spec.time === 'day'
    if (!spec.water.show) {
      const ground = ctx.createLinearGradient(0, horizon, 0, h)
      if (day) {
        ground.addColorStop(0, rgba(mix(spec.sky[1], '#7f9c8a', 0.4), 0.96))
        ground.addColorStop(1, 'rgba(28,42,36,0.98)')
      } else {
        ground.addColorStop(0, rgba(mix(spec.sky[1], '#080a10', 0.55), 0.95))
        ground.addColorStop(1, '#050609')
      }
      ctx.fillStyle = ground
      ctx.fillRect(0, horizon, w, bandH)
      ctx.strokeStyle = day ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)'
      ctx.lineWidth = 1
      for (let i = 1; i < 4; i += 1) {
        const y = horizon + (bandH * i) / 4
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      return
    }

    const base = ctx.createLinearGradient(0, horizon, 0, h)
    if (day) {
      base.addColorStop(0, rgba(mix(spec.sky[1], '#3f6f84', 0.55), 1))
      base.addColorStop(1, '#24414c')
    } else {
      base.addColorStop(0, rgba(mix(spec.sky[1], '#05070c', 0.45), 1))
      base.addColorStop(1, '#03040a')
    }
    ctx.fillStyle = base
    ctx.fillRect(0, horizon, w, bandH)

    const bandTop = horizon - bandH
    if (bandTop > 0 && scratch.width > 0) {
      sctx.setTransform(1, 0, 0, 1, 0, 0)
      sctx.clearRect(0, 0, scratch.width, scratch.height)
      sctx.drawImage(
        canvas,
        0,
        Math.round(bandTop * dpr),
        canvas.width,
        Math.round(bandH * dpr),
        0,
        0,
        scratch.width,
        scratch.height,
      )
      ctx.save()
      ctx.globalAlpha = day ? 0.06 + 0.22 * spec.water.reflection : 0.1 + 0.42 * spec.water.reflection
      for (let y = 0; y < bandH; y += 2) {
        const step = Math.min(2, bandH - y)
        const srcY = Math.max(0, scratch.height - (y + step) * dpr)
        const wobble =
          Math.sin(y * 0.065 + paint.t * 1.2) * (1.2 + 2.4 * spec.water.reflection) +
          Math.sin(y * 0.17 - paint.t * 0.8) * 0.9
        ctx.drawImage(scratch, 0, srcY, scratch.width, step * dpr, wobble, horizon + y, w, step)
      }
      ctx.restore()
    }

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    if (spec.time === 'night') {
      ctx.globalAlpha = 0.08 * spec.water.reflection
      ctx.drawImage(whiteGlow, w * 0.78 - w * 0.16, horizon, w * 0.32, bandH)
      ctx.globalAlpha = 0.07 * spec.water.reflection
      ctx.drawImage(warmGlow, w * 0.18, horizon, w * 0.64, bandH)
    }
    ctx.fillStyle = day ? 'rgba(255,255,255,0.1)' : 'rgba(196,216,236,0.05)'
    for (let i = 0; i < 5; i += 1) {
      const y = horizon + (bandH * (i + 1)) / 7
      const offset = Math.sin(paint.t * 0.6 + i * 1.7) * w * 0.06
      ctx.fillRect(w * 0.06 + offset, y, w * 0.88, 1)
    }
    ctx.restore()

    const depth = ctx.createLinearGradient(0, horizon, 0, h)
    if (day) {
      depth.addColorStop(0, 'rgba(30,52,62,0)')
      depth.addColorStop(0.65, 'rgba(30,52,62,0.08)')
      depth.addColorStop(1, 'rgba(22,40,48,0.24)')
    } else {
      depth.addColorStop(0, 'rgba(3,5,10,0)')
      depth.addColorStop(0.65, 'rgba(3,5,10,0.22)')
      depth.addColorStop(1, 'rgba(2,3,7,0.52)')
    }
    ctx.fillStyle = depth
    ctx.fillRect(0, horizon, w, bandH)
  }

  function drawFade(now: number): void {
    if (!fadeAt || !previous.width) return
    const progress = (now - fadeAt) / TRANSITION_MS
    if (progress >= 1) {
      fadeAt = 0
      return
    }
    const alpha = (1 - progress) * (1 - progress) * 0.92
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = alpha
    ctx.drawImage(previous, 0, 0)
    ctx.globalAlpha = 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function render(now: number): void {
    if (!cssW || !cssH) return
    const spec = getSpec()
    const clock = reduced ? 1.2 : now / 1000

    const nextStars = Math.max(0, Math.min(MAX_STARS, Math.round(spec.particles.stars)))
    if (nextStars !== starCount) {
      stars = makeStars(nextStars)
      starCount = nextStars
    }
    const nextFlies = Math.max(0, Math.min(MAX_FLIES, Math.round(spec.particles.fireflies)))
    if (nextFlies !== flyCount) {
      flies = makeFlies(nextFlies)
      flyCount = nextFlies
    }
    if (spec.warm !== warmHex) {
      warmHex = spec.warm
      warmGlow = makeGlow(spec.warm)
    }
    if (spec.accent !== accentHex) {
      accentHex = spec.accent
      accentGlow = makeGlow(spec.accent)
    }

    const horizon = cssH * HORIZON_RATIO
    paint.w = cssW
    paint.h = cssH
    paint.horizon = horizon
    paint.cx = cssW * 0.5
    paint.cy = cssH * 0.39
    paint.r = Math.min(cssW * 0.205, cssH * 0.215)
    paint.t = clock
    paint.spec = spec
    paint.warmGlow = warmGlow
    paint.accentGlow = accentGlow

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#04050a'
    ctx.fillRect(0, 0, cssW, cssH)

    paintSky(paint)
    paintStars(paint, stars, buckets)
    paintCelestial(paint)
    paintRidge(paint)
    paintPavilions(paint)
    if (spec.motif === 'turntable') paintTurntable(paint)
    else paintFerris(paint)
    paintBridge(paint)
    paintFireflies(paint, flies)
    paintFireworks(paint, bursts, clock)
    paintWater()
    paintFog(paint)
    paintGrade(ctx, cssW, cssH, vignette, spec.time === 'day')
    drawFade(now)
  }

  function frame(now: number): void {
    if (!running) return
    raf = requestAnimationFrame(frame)
    render(now)
  }

  function startLoop(): void {
    if (running) return
    running = true
    raf = requestAnimationFrame(frame)
  }

  function stopLoop(): void {
    running = false
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  function onMotionChange(): void {
    reduced = media.matches
    stopLoop()
    if (reduced) render(performance.now())
    else startLoop()
  }

  function invalidate(): void {
    if (!started) return
    if (reduced) {
      render(performance.now())
      return
    }
    if (!previous.width) return
    pctx.setTransform(1, 0, 0, 1, 0, 0)
    pctx.clearRect(0, 0, previous.width, previous.height)
    pctx.drawImage(canvas, 0, 0)
    fadeAt = performance.now()
  }

  function start(): void {
    if (started) return
    started = true
    resize()
    if (reduced) render(performance.now())
    else startLoop()
  }

  function dispose(): void {
    started = false
    stopLoop()
    observer.disconnect()
    media.removeEventListener('change', onMotionChange)
  }

  const observer = new ResizeObserver(() => {
    const changed = resize()
    if (changed && reduced) render(performance.now())
  })
  observer.observe(wrap)
  media.addEventListener('change', onMotionChange)

  return { start, dispose, invalidate }
}

/* ---------------- 组件 ---------------- */

export function SceneCanvas({ scene, className }: { scene: SceneSpec; className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const specRef = useRef(scene)
  specRef.current = scene
  const engineRef = useRef<Engine | null>(null)
  const keyRef = useRef('')

  useEffect(() => {
    const key = JSON.stringify(scene)
    if (key === keyRef.current) return
    keyRef.current = key
    engineRef.current?.invalidate()
  }, [scene])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const engine = createEngine(canvas, wrap, ctx, () => specRef.current)
    if (!engine) return
    engineRef.current = engine
    engine.start()
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      className={className ? 'sc-canvas-wrap ' + className : 'sc-canvas-wrap'}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="sc-canvas" />
    </div>
  )
}
