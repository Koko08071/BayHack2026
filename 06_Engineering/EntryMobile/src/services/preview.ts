/**
 * 拆解现场示意图：给记录生成一张「能辨认位置与朝向」的初始参考图。
 *
 * 两种状态：
 *  - intact：还没开始拆，整件完整（新建记录时用）
 *  - torn  ：已经拆掉几件，原位露出空槽（预制记录 / 回看时用）
 *
 * 为什么用程序画而不是找照片：路演现场不可能正好有一把拆到一半的键盘；
 * 示意图能精确对上记录里的零件坐标，复装时高亮不会错位；体积小、离线可用。
 */

const cache = new Map<string, string>()

type Ctx = CanvasRenderingContext2D
export type PhotoVariant = 'intact' | 'torn'

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function backdrop(ctx: Ctx, w: number, h: number) {
  const bg = ctx.createLinearGradient(0, 0, 0, h)
  bg.addColorStop(0, '#131316')
  bg.addColorStop(0.55, '#17171b')
  bg.addColorStop(1, '#0e0e11')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.24, 20, w * 0.5, h * 0.3, w * 0.62)
  glow.addColorStop(0, 'rgba(255, 236, 205, 0.14)')
  glow.addColorStop(0.5, 'rgba(255, 236, 205, 0.04)')
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, w, h)
}

function caption(ctx: Ctx, text: string) {
  ctx.save()
  ctx.fillStyle = 'rgba(244,244,246,0.30)'
  ctx.font = '20px "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.fillText(text, 40, 756)
  ctx.restore()
}

/* ---------------- 键盘 ---------------- */

interface KeySpec {
  label: string
  w: number
  gone?: boolean
}

function keyRows(torn: boolean): KeySpec[][] {
  const gone = (labels: string[], targets: string[]): KeySpec[] =>
    labels.map((label) => ({ label, w: 1, gone: torn && targets.includes(label) }))
  return [
    gone(['Esc', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'PrtSc', 'Ins', 'Del'], ['Esc']),
    gone(['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Backspace'], []),
    gone(['Tab', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'], ['Q', 'Y']),
    [
      { label: 'Caps', w: 1.6 },
      ...gone(['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'"], []),
      { label: 'Enter', w: 2.1 },
    ],
    [
      { label: 'Shift', w: 2.2 },
      ...gone(['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/'], []),
      { label: 'Shift', w: 2.5 },
    ],
    [
      { label: 'Ctrl', w: 1.3 },
      { label: 'Win', w: 1.2 },
      { label: 'Alt', w: 1.2 },
      { label: 'Space', w: 5.4, gone: torn },
      { label: 'Alt', w: 1.2 },
      { label: 'Fn', w: 1.2 },
      { label: 'Ctrl', w: 1.3 },
    ],
  ]
}

function drawKey(ctx: Ctx, x: number, y: number, w: number, h: number, spec: KeySpec) {
  const r = 7
  if (spec.gone) {
    roundRect(ctx, x, y, w, h, r)
    ctx.fillStyle = '#0b0b0d'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.16, 0, Math.PI * 2)
    ctx.fillStyle = '#1d1d22'
    ctx.fill()
    return
  }
  roundRect(ctx, x, y, w, h, r)
  const g = ctx.createLinearGradient(x, y, x, y + h)
  g.addColorStop(0, '#ececf0')
  g.addColorStop(0.72, '#d6d6dc')
  g.addColorStop(1, '#c3c3ca')
  ctx.fillStyle = g
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'
  ctx.lineWidth = 1
  ctx.stroke()
  const size = spec.label.length > 2 ? 14 : 17
  ctx.fillStyle = 'rgba(48,48,56,0.82)'
  ctx.font = `600 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(spec.label, x + w / 2, y + h / 2 + 1)
  ctx.textAlign = 'start'
  ctx.textBaseline = 'alphabetic'
}

function drawKeyboard(torn: boolean): string {
  const W = 1200
  const H = 800
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  backdrop(ctx, W, H)

  const bx = 96
  const by = 176
  const bw = W - bx * 2
  const bh = 468
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 14
  roundRect(ctx, bx, by, bw, bh, 26)
  const shell = ctx.createLinearGradient(bx, by, bx, by + bh)
  shell.addColorStop(0, '#3b3b42')
  shell.addColorStop(0.5, '#303036')
  shell.addColorStop(1, '#24242a')
  ctx.fillStyle = shell
  ctx.fill()
  ctx.restore()

  roundRect(ctx, bx, by, bw, bh, 26)
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  const pad = 20
  roundRect(ctx, bx + pad, by + pad, bw - pad * 2, bh - pad * 2, 16)
  ctx.fillStyle = '#191920'
  ctx.fill()

  const rows = keyRows(torn)
  const gap = 7
  const areaX = bx + pad + 14
  const areaY = by + pad + 14
  const areaW = bw - pad * 2 - 28
  const areaH = bh - pad * 2 - 28
  const rowH = (areaH - gap * (rows.length - 1)) / rows.length

  rows.forEach((row, rowIndex) => {
    const units = row.reduce((sum, k) => sum + k.w, 0)
    const unitW = (areaW - gap * (row.length - 1)) / units
    let x = areaX + (areaW - (unitW * units + gap * (row.length - 1))) / 2
    const y = areaY + rowIndex * (rowH + gap)
    row.forEach((spec) => {
      const w = unitW * spec.w
      drawKey(ctx, x, y, w, rowH, spec)
      x += w + gap
    })
  })

  const dirX = bx + bw - 150
  const dirY = by + bh - 106
  const dirW = 34
  const dirGap = 5
  const dirs: Array<[string, number, number]> = [
    ['↑', dirX, dirY],
    ['←', dirX - dirW - dirGap, dirY + dirW + dirGap],
    ['↓', dirX, dirY + dirW + dirGap],
    ['→', dirX + dirW + dirGap, dirY + dirW + dirGap],
  ]
  dirs.forEach(([label, x, y]) => {
    drawKey(ctx, x, y, dirW, dirW, { label, w: 1, gone: torn })
  })

  caption(ctx, torn ? '拆解前参考 · 白色机械键盘 · 已取下 5 件' : '拆解前参考 · 白色机械键盘 · 俯拍')
  return canvas.toDataURL('image/jpeg', 0.86)
}

/* ---------------- 手柄 ---------------- */

function drawHandle(torn: boolean): string {
  const W = 1200
  const H = 800
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  backdrop(ctx, W, H)

  const cx = W / 2
  const cy = 420
  const r = 186

  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.6)'
  ctx.shadowBlur = 46
  ctx.shadowOffsetY = 18
  ctx.beginPath()
  ctx.arc(cx - 200, cy, r, 0, Math.PI * 2)
  ctx.arc(cx + 200, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  const bodyPath = new Path2D()
  bodyPath.arc(cx - 200, cy, r, 0, Math.PI * 2)
  bodyPath.arc(cx + 200, cy, r, 0, Math.PI * 2)
  bodyPath.rect(cx - 200, cy - r * 0.62, 400, r * 1.24)
  const shell = ctx.createLinearGradient(cx - 380, cy - 180, cx + 380, cy + 200)
  shell.addColorStop(0, '#e9e9ef')
  shell.addColorStop(0.45, '#d5d5dd')
  shell.addColorStop(1, '#b9b9c3')
  ctx.fillStyle = shell
  ctx.fill(bodyPath)
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 2
  ctx.stroke(bodyPath)

  roundRect(ctx, cx - 140, cy - 108, 280, 216, 28)
  ctx.fillStyle = '#c6c6d0'
  ctx.fill()

  if (torn) {
    /* 中间两个轴孔露出来 */
    for (const dx of [-64, 64]) {
      roundRect(ctx, cx + dx - 26, cy - 62, 52, 124, 26)
      ctx.fillStyle = '#0a0a0c'
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    /* 左圆环：圆盘已拆走 */
    ctx.beginPath()
    ctx.arc(cx - 200, cy, 104, 0, Math.PI * 2)
    ctx.fillStyle = '#141418'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx - 200, cy, 26, 0, Math.PI * 2)
    ctx.fillStyle = '#1e1e24'
    ctx.fill()

    /* 右圆环：彩键模块已拆走 */
    const keyPos: Array<[number, number]> = [
      [cx + 200, cy - 56],
      [cx + 200 - 56, cy],
      [cx + 200 + 56, cy],
      [cx + 200, cy + 56],
    ]
    keyPos.forEach(([x, y]) => {
      ctx.beginPath()
      ctx.arc(x, y, 21, 0, Math.PI * 2)
      ctx.fillStyle = '#3c3c44'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'
      ctx.lineWidth = 1.5
      ctx.stroke()
    })

    /* 上壳已拆：虚线提示原位 */
    ctx.save()
    ctx.setLineDash([10, 8])
    ctx.strokeStyle = 'rgba(255, 214, 150, 0.5)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx - 200, cy, r + 10, 0, Math.PI * 2)
    ctx.arc(cx + 200, cy, r + 10, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  } else {
    /* 完整状态：两根黑轴、绿面圆盘、彩键模块都在 */
    for (const dx of [-64, 64]) {
      roundRect(ctx, cx + dx - 22, cy - 52, 44, 104, 22)
      ctx.fillStyle = '#22222a'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.16)'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    const dial = ctx.createRadialGradient(cx - 216, cy - 28, 12, cx - 200, cy, 110)
    dial.addColorStop(0, '#8fe0a8')
    dial.addColorStop(1, '#3f9c62')
    ctx.beginPath()
    ctx.arc(cx - 200, cy, 104, 0, Math.PI * 2)
    ctx.fillStyle = dial
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx - 200, cy, 26, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(20,40,26,0.5)'
    ctx.fill()

    const keyColors = ['#e0a03c', '#5fbf7a', '#d24b46', '#6f9fe0']
    const keyPos: Array<[number, number]> = [
      [cx + 200, cy - 56],
      [cx + 200 - 56, cy],
      [cx + 200 + 56, cy],
      [cx + 200, cy + 56],
    ]
    keyPos.forEach(([x, y], i) => {
      ctx.beginPath()
      ctx.arc(x, y, 21, 0, Math.PI * 2)
      ctx.fillStyle = keyColors[i]
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'
      ctx.lineWidth = 1.5
      ctx.stroke()
    })
  }

 caption(ctx, torn ? '拆解前参考 · 手柄 · 已取下上壳与模块' : '拆解前参考 · 手柄 · 俯拍')
  return canvas.toDataURL('image/jpeg', 0.86)
}

/** 取一张示意图（带内存缓存） */
export function demoPhoto(kind: 'keyboard' | 'handle', variant: PhotoVariant = 'torn'): string {
  const key = kind + ':' + variant
  const hit = cache.get(key)
  if (hit) return hit
  const url = kind === 'keyboard' ? drawKeyboard(variant === 'torn') : drawHandle(variant === 'torn')
  if (url) cache.set(key, url)
  return url
}

/** 根据记录内容挑示意图；新建记录用完整图，已有记录用拆到一半的图 */
export function demoPhotoFor(
  recordId: string,
  buildId?: string,
  variant: PhotoVariant = 'torn',
): string {
  if (recordId.includes('keyboard')) return demoPhoto('keyboard', variant)
  if (buildId === 'handle' || recordId.includes('handle')) return demoPhoto('handle', variant)
  return demoPhoto('keyboard', variant)
}
