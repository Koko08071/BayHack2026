/**
 * 台面灯光：软件 → 硬件的输出通道。
 *
 * 硬件事实（BayHack 拼搭台）：四片可取下浅盘 A/B/C/D，各自一段灯带，中央留哑光拼搭垫。
 * 软件只需要「点亮哪一盘」，具体是 ESP32 还是屏幕模拟由这里决定：
 *   - sim  ：界面里的台面示意图高亮（没接硬件时，路演也能讲清）
 *   - http ：真实灯带，向台面控制器发一次请求
 */

import type { Zone } from '../domain/types'

export type StationSource = 'sim' | 'http'

export interface StationConfig {
  source: StationSource
  /** 例如 http://192.0.2.10 （ESP32 热点） */
  endpoint: string
}

const CONFIG_KEY = 'matter.station.config'
const LAST_KEY = 'matter.station.last'
export const LIGHT_EVENT = 'matter:light-changed'

export const ZONE_LABEL: Record<Zone, string> = {
  A: 'A 盘',
  B: 'B 盘',
  C: 'C 盘',
  D: 'D 盘',
  center: '中央拼搭垫',
}

export function getStationConfig(): StationConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StationConfig>
      return { source: parsed.source === 'http' ? 'http' : 'sim', endpoint: String(parsed.endpoint ?? '') }
    }
  } catch {
    /* ignore */
  }
  return { source: 'sim', endpoint: '' }
}

export function setStationConfig(config: StationConfig): void {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
  } catch {
    /* ignore */
  }
}

export function currentZone(): Zone | null {
  try {
    const z = localStorage.getItem(LAST_KEY)
    return z === 'A' || z === 'B' || z === 'C' || z === 'D' || z === 'center' ? z : null
  } catch {
    return null
  }
}

function publish(zone: Zone | null) {
  try {
    if (zone) localStorage.setItem(LAST_KEY, zone)
    else localStorage.removeItem(LAST_KEY)
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent(LIGHT_EVENT, { detail: zone }))
  } catch {
    /* ignore */
  }
}

/**
 * 点亮一片盘。传 null 表示全灭。
 * 永远不抛错：硬件不在线时界面照常演示。
 */
export async function lightZone(zone: Zone | null, intensity = 1): Promise<void> {
  publish(zone)
  const config = getStationConfig()
  if (config.source !== 'http' || !config.endpoint) return
  const base = config.endpoint.replace(/\/+$/, '')
  const url = zone
    ? `${base}/light?zone=${encodeURIComponent(zone)}&level=${Math.round(intensity * 100)}`
    : `${base}/light?zone=off`
  try {
    await fetch(url, { method: 'GET', mode: 'no-cors', cache: 'no-store' })
  } catch {
    /* 硬件离线：静默，界面已用模拟态呈现 */
  }
}

/** 探测控制器是否在线（用于设置页显示「已连接 / 未连接」） */
export async function pingStation(endpoint = getStationConfig().endpoint): Promise<boolean> {
  if (!endpoint) return false
  const base = endpoint.replace(/\/+$/, '')
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 1500)
  try {
    const res = await fetch(`${base}/status`, { signal: controller.signal, cache: 'no-store' })
    return res.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

export function onLightChange(handler: (zone: Zone | null) => void): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<Zone | null>).detail
    handler(detail ?? null)
  }
  window.addEventListener(LIGHT_EVENT, listener)
  return () => window.removeEventListener(LIGHT_EVENT, listener)
}

/* ---------------- 显示模式（手持 / 罩内） ---------------- */

export interface DisplayConfig {
  /** 画面旋转角度 */
  rotate: 0 | 90 | 180 | 270
  /** 镜面反射：罩内从镜子里看时需要水平翻转 */
  mirror: boolean
}

const DISPLAY_KEY = 'matter.display.config'

export function getDisplayConfig(): DisplayConfig {
  try {
    const raw = localStorage.getItem(DISPLAY_KEY)
    if (raw) {
      const p = JSON.parse(raw) as Partial<DisplayConfig>
      const rotate = p.rotate === 90 || p.rotate === 180 || p.rotate === 270 ? p.rotate : 0
      return { rotate, mirror: Boolean(p.mirror) }
    }
  } catch {
    /* ignore */
  }
  return { rotate: 0, mirror: false }
}

export function setDisplayConfig(config: DisplayConfig): void {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(config))
  } catch {
    /* ignore */
  }
}