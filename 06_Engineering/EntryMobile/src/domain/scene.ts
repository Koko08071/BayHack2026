/**
 * 数字场景规格：把「用户的描述」变成可渲染、可局部修改、可保存的结构。
 *
 * 为什么是结构化而不是一张生成图：
 *  - PRD REQ-07 要求「改一处，已认可的部分保留」——结构化才能只改一个字段；
 *  - 实物特征要能指认来源——每个元素都能标出「来自你拼的圆盘」；
 *  - 路演要秒级响应——本地渲染，不等模型出图。
 */

import type { SceneSpec } from './types'

export const DEFAULT_SCENE: SceneSpec = {
  title: '未命名场景',
  time: 'night',
  motif: 'ferris',
  sky: ['#0b1220', '#1c2a3a'],
  warm: '#ffb86b',
  accent: '#6fd3c7',
  ferris: { show: true, speed: 0.35, glow: 0.75, cabins: 8 },
  pavilions: { show: true, colors: ['#e0a03c', '#5fbf7a', '#d24b46', '#6f9fe0'], glow: 0.6 },
  bridge: { show: true, lights: 12, warmth: 0.8 },
  water: { show: true, reflection: 0.55 },
  particles: { fireflies: 24, stars: 90, fireworks: false },
  fog: 0.35,
  notes: [],
}

export function cloneScene(scene: SceneSpec): SceneSpec {
  return {
    ...scene,
    sky: [...scene.sky] as [string, string],
    ferris: { ...scene.ferris },
    pavilions: { ...scene.pavilions, colors: [...scene.pavilions.colors] },
    bridge: { ...scene.bridge },
    water: { ...scene.water },
    particles: { ...scene.particles },
    notes: [...scene.notes],
  }
}

const HEX = /^#[0-9a-f]{6}$/i

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value : fallback
}

function text(value: unknown, fallback: string, max = 40): string {
  if (typeof value !== 'string') return fallback
  const t = value.trim().slice(0, max)
  return t || fallback
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * 把模型给出的 patch 合并进现有场景。
 * 只接受认识的字段，颜色 / 数值都做校验与夹紧，坏数据不会把画面搞崩。
 */
export function mergeScene(base: SceneSpec, patch: unknown): SceneSpec {
  const next = cloneScene(base)
  if (!isRecord(patch)) return next

  next.title = text(patch.title, next.title, 24)
  next.time = patch.time === 'day' ? 'day' : patch.time === 'night' ? 'night' : next.time
  next.motif = patch.motif === 'turntable' ? 'turntable' : patch.motif === 'ferris' ? 'ferris' : next.motif

  if (Array.isArray(patch.sky) && patch.sky.length >= 2) {
    next.sky = [color(patch.sky[0], next.sky[0]), color(patch.sky[1], next.sky[1])]
  }
  next.warm = color(patch.warm, next.warm)
  next.accent = color(patch.accent, next.accent)

  if (isRecord(patch.ferris)) {
    const f = patch.ferris
    next.ferris = {
      show: bool(f.show, next.ferris.show),
      speed: num(f.speed, next.ferris.speed, 0, 2),
      glow: num(f.glow, next.ferris.glow, 0, 1),
      cabins: Math.round(num(f.cabins, next.ferris.cabins, 3, 16)),
    }
  }

  if (isRecord(patch.pavilions)) {
    const p = patch.pavilions
    const colors = Array.isArray(p.colors)
      ? p.colors.filter((c): c is string => typeof c === 'string' && HEX.test(c)).slice(0, 6)
      : []
    next.pavilions = {
      show: bool(p.show, next.pavilions.show),
      colors: colors.length ? colors : next.pavilions.colors,
      glow: num(p.glow, next.pavilions.glow, 0, 1),
    }
  }

  if (isRecord(patch.bridge)) {
    const b = patch.bridge
    next.bridge = {
      show: bool(b.show, next.bridge.show),
      lights: Math.round(num(b.lights, next.bridge.lights, 0, 40)),
      warmth: num(b.warmth, next.bridge.warmth, 0, 1),
    }
  }

  if (isRecord(patch.water)) {
    next.water = {
      show: bool(patch.water.show, next.water.show),
      reflection: num(patch.water.reflection, next.water.reflection, 0, 1),
    }
  }

  if (isRecord(patch.particles)) {
    const p = patch.particles
    next.particles = {
      fireflies: Math.round(num(p.fireflies, next.particles.fireflies, 0, 80)),
      stars: Math.round(num(p.stars, next.particles.stars, 0, 220)),
      fireworks: bool(p.fireworks, next.particles.fireworks),
    }
  }

  next.fog = num(patch.fog, next.fog, 0, 1)
  return next
}

/** 用户说的一句话，记进 notes，重复不追加 */
export function addNote(scene: SceneSpec, note: string): SceneSpec {
  const t = note.trim().slice(0, 60)
  if (!t) return scene
  if (scene.notes.includes(t)) return scene
  return { ...scene, notes: [...scene.notes, t].slice(-8) }
}

/** 哪些元素来自实物、哪些来自用户说的话 —— 用于「你能指出这一处来自哪里」 */
export function provenance(scene: SceneSpec): Array<{ label: string; source: '实物' | '你的描述' }> {
  const rows: Array<{ label: string; source: '实物' | '你的描述' }> = []
  if (scene.ferris.show) {
    rows.push(
      scene.motif === 'ferris'
        ? { label: '摩天轮的两个圆环 ← 手柄的两片圆盘', source: '实物' }
        : { label: '双唱盘 ← 手柄的两个圆环', source: '实物' },
    )
  }
  if (scene.pavilions.show) {
    rows.push({ label: `小亭的配色 ← 手柄的四颗彩键（${scene.pavilions.colors.length} 种）`, source: '实物' })
  }
  if (scene.bridge.show) {
    rows.push({ label: '中间的桥 ← 手柄中间的连接处', source: '实物' })
  }
  if (scene.time === 'night') rows.push({ label: '夜色', source: '你的描述' })
  if (scene.bridge.lights > 0) {
    rows.push({ label: `桥上的 ${scene.bridge.lights} 盏暖黄灯`, source: '你的描述' })
  }
  rows.push(
    scene.particles.fireworks
      ? { label: '烟花', source: '你的描述' }
      : { label: '不放烟花，保持安静', source: '你的描述' },
  )
  return rows
}

/** 一句话概述当前场景，给对话回复用 */
export function sceneSentence(scene: SceneSpec): string {
  const parts: string[] = []
  parts.push(scene.time === 'night' ? '夜色' : '白天')
  if (scene.ferris.show) parts.push(scene.motif === 'ferris' ? '摩天轮' : '双唱盘')
  if (scene.pavilions.show) parts.push(`${scene.pavilions.colors.length} 座小亭`)
  if (scene.bridge.show) parts.push(`${scene.bridge.lights} 盏桥灯`)
  if (scene.water.show) parts.push('水面倒影')
  if (scene.particles.fireflies > 0) parts.push(`${scene.particles.fireflies} 只萤火虫`)
  return parts.join('、')
}

/** 稳定的「同一句话是否产生了不同画面」检查：把关键字段拼成指纹 */
export function sceneFingerprint(scene: SceneSpec): string {
  return [
    scene.time,
    scene.motif,
    scene.ferris.show ? 1 : 0,
    scene.ferris.speed.toFixed(2),
    scene.ferris.glow.toFixed(2),
    scene.pavilions.show ? 1 : 0,
    scene.pavilions.colors.join(''),
    scene.bridge.show ? 1 : 0,
    scene.bridge.lights,
    scene.bridge.warmth.toFixed(2),
    scene.water.show ? 1 : 0,
    scene.particles.fireflies,
    scene.particles.fireworks ? 1 : 0,
    scene.fog.toFixed(2),
  ].join('|')
}