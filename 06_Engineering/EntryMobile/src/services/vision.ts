/**
 * 识别链路接口层（给视觉识别队友）
 *
 * 这一层只做三件事：
 *   1. 连上识别服务（WebSocket 推流，或 HTTP 轮询，二选一）
 *   2. 把对方可能的各种字段名，收敛成唯一的 VisionSnapshot
 *   3. 断线重连、乱序丢弃、超时保护 —— 识别不可用时不影响原来的预制流程
 *
 * 队友只需要产出一份这样的 JSON（字段名宽松，下面 normalize 都能认）：
 *   { "type": "vision", "modelId": "19507D", "step": 2,
 *     "installed": ["axle_01", "axle_02", "shell_b"],
 *     "missing": [], "stable": true, "confidence": 0.86, "ts": 1766... }
 *
 * step 的含义：**已完成到第几步**（0 = 还没开始，4 = 四步都完成）。
 * 只关心 step 也可以，installed 会原样透传给界面显示。
 */

import { useEffect, useRef, useState } from 'react'

export type VisionStatus = 'off' | 'connecting' | 'online' | 'error'

export interface VisionSnapshot {
  /** 1 = 旧视觉快照；2 = 八动作服务的 assembly_state */
  protocol: 1 | 2
  /** 已完成的步骤数（0..total） */
  step: number
  /** v2：当前步号（1-based） */
  currentStep: number
  /** v2：总步数 */
  totalSteps: number
  /** v2：ready / correct / incorrect / waiting / completed / reset */
  status: string
  /** v2：错误对象 */
  error: { code: string; message: string } | null
  /** v2：服务端提示 */
  hint: string
  /** v2：会话与版本，用于去重 */
  sessionId: string
  revision: number
  /** 识别到的已装零件 id */
  installed: string[]
  /** 识别说还差的零件（可选） */
  missing: string[]
  /** 证据是否稳定（手在动 / 画面模糊时建议 false） */
  stable: boolean
  /** 0..1 */
  confidence: number
  /** 对方附带的提示，例如「手挡住了孔位」 */
  message: string
  at: number
  /** 原始消息，调试面板会显示 */
  raw: unknown
}

export interface VisionOptions {
  /** ws://ip:port 或 http://ip:port/state */
  endpoint: string
  /** v2 握手用的模型 id，例如 19507D */
  modelId?: string
  /** HTTP 轮询间隔 */
  intervalMs?: number
  /** 总步骤数，用于夹紧 step */
  total?: number
}

export interface VisionHandle {
  close: () => void
}

export const DEFAULT_VISION_ENDPOINT_KEY = 'matter.vision.endpoint'
export const DEFAULT_VISION_ENABLED_KEY = 'matter.vision.enabled'
/** 识别服务的模型 id（与后端 session.py 的 MODEL_ID 一致） */
export const DEFAULT_VISION_MODEL = '19507D'

/**
 * 默认识别地址：连「打开这个页面的这台电脑」的 8000 端口。
 * 手机从同一个 dev server 打开时，会自动指向跑后端的那台机器，不用手填 IP。
 */
export function defaultVisionUrl(): string {
  try {
    const host = window.location.hostname || ''
    return host ? `ws://${host}:8000/ws` : ''
  } catch {
    return ''
  }
}

export const DEFAULT_VISION_URL = defaultVisionUrl()

function pickNumber(source: Record<string, unknown>, keys: string[], fallback: number): number {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value)
    }
  }
  return fallback
}

function pickBool(source: Record<string, unknown>, keys: string[], fallback: boolean): boolean {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'boolean') return value
    if (value === 1 || value === '1' || value === 'true') return true
    if (value === 0 || value === '0' || value === 'false') return false
  }
  return fallback
}

function pickArray(source: Record<string, unknown>, keys: string[]): string[] {
  for (const key of keys) {
    const value = source[key]
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === 'string') return item
          if (item && typeof item === 'object') {
            const id = (item as Record<string, unknown>).id ?? (item as Record<string, unknown>).partId
            if (typeof id === 'string') return id
          }
          return ''
        })
        .filter(Boolean)
    }
  }
  return []
}

/**
 * 把任意形状的识别消息收敛成 VisionSnapshot。
 * 认不出来的返回 null（这类消息直接丢弃，不污染状态）。
 */
export function normalizeVision(input: unknown, total = 4): VisionSnapshot | null {
  if (!input || typeof input !== 'object') return null
  const root = input as Record<string, unknown>
  const nested =
    root.data && typeof root.data === 'object' ? (root.data as Record<string, unknown>) : {}
  const source: Record<string, unknown> = { ...nested, ...root }

  const type = typeof root.type === 'string' ? root.type : ''

  // v2：八动作服务的装配状态（PC 推 JSON，手机只负责显示/播报）
  if (type === 'assembly_state' || type === 'completed' || type === 'reset') {
    const totalSteps = Math.max(1, Math.round(pickNumber(root, ['totalSteps', 'total'], total)))
    const finished = type === 'completed'
    const reset = type === 'reset'
    const currentStep = reset
      ? 0
      : Math.max(0, Math.min(totalSteps, Math.round(pickNumber(root, ['step'], finished ? totalSteps : 0))))
    const errorSource =
      root.error && typeof root.error === 'object' ? (root.error as Record<string, unknown>) : null
    const error = errorSource
      ? {
          code: typeof errorSource.code === 'string' ? errorSource.code : '',
          message: typeof errorSource.message === 'string' ? errorSource.message : '',
        }
      : null
    const hint = typeof root.hint === 'string' ? root.hint : ''
    return {
      protocol: 2,
      step: finished ? totalSteps : currentStep,
      currentStep,
      totalSteps,
      status: reset ? 'reset' : finished ? 'completed' : String(root.status ?? ''),
      error,
      hint,
      sessionId: typeof root.sessionId === 'string' ? root.sessionId : '',
      revision: Math.round(pickNumber(root, ['revision'], 0)),
      // 后端给的 installedParts 是「已装」，targetParts 是「本步还差」。
      // 早期版本把 targetParts 当已装用了，这里两个字段都认，缺哪个退哪个。
      installed: pickArray(source, ['installed', 'installedParts', 'parts']),
      missing: pickArray(source, ['targetParts', 'missingParts', 'missing', 'remaining']),
      stable: true,
      confidence: 1,
      message: error?.message || hint,
      at: Date.now(),
      raw: input,
    }
  }

  const progress =
    source.progress && typeof source.progress === 'object'
      ? (source.progress as Record<string, unknown>)
      : {}

  const step = pickNumber(
    { ...progress, ...source },
    ['step', 'stepIndex', 'currentStep', 'confirmed', 'done', 'completedSteps'],
    Number.NaN,
  )
  const installed = pickArray(source, ['installed', 'installedParts', 'parts', 'targetParts'])
  const missing = pickArray(source, ['missing', 'missingParts', 'remaining'])
  const completed = pickBool(source, ['completed', 'done', 'finished'], false)

  // 一条消息里既没有 step 也没有零件列表，就当作无关消息
  if (!Number.isFinite(step) && installed.length === 0 && !completed) return null

  const rawStep = completed ? total : Number.isFinite(step) ? step : installed.length
  return {
    protocol: 1,
    step: Math.max(0, Math.min(total, Math.round(rawStep))),
    currentStep: Math.max(0, Math.min(total, Math.round(rawStep))),
    totalSteps: total,
    status: completed ? 'completed' : '',
    error: null,
    hint: '',
    sessionId: '',
    revision: 0,
    installed,
    missing,
    stable: pickBool(source, ['stable', 'settled', 'isStable'], true),
    confidence: Math.max(
      0,
      Math.min(1, pickNumber(source, ['confidence', 'conf', 'score'], 1)),
    ),
    message: typeof source.message === 'string' ? source.message : '',
    at: Date.now(),
    raw: input,
  }
}

/**
 * v2 的 step 是「当前正在做的步」（1 起），不是「已完成步数」。
 * 用已装零件反推真正完成的步数，跳步/乱序时也不会误判成提前完成。
 */
export function completedSteps(installed: string[], steps: string[][]): number {
  const set = new Set(installed)
  let done = 0
  for (const group of steps) {
    if (!group.length) continue
    if (group.every((id) => set.has(id))) done += 1
    else break
  }
  return done
}

function isWs(endpoint: string): boolean {
  return /^wss?:\/\//i.test(endpoint)
}

/**
 * 连接识别服务。返回 handle，调用 close() 停止。
 * 连接失败会自动重试；识别服务完全不在线时，界面照常走预制流程。
 */
export function connectVision(
  options: VisionOptions,
  onSnapshot: (snapshot: VisionSnapshot) => void,
  onStatus: (status: VisionStatus, detail?: string) => void,
): VisionHandle {
  const total = options.total ?? 4
  const modelId = options.modelId ?? '19507D'
  const intervalMs = options.intervalMs ?? 500
  let closed = false
  let retry = 0
  let socket: WebSocket | null = null
  let timer: number | undefined
  let lastStep = -1
  let lastSession = ''
  let lastRevision = -1
  let heartbeat: number | undefined

  const emit = (payload: unknown) => {
    if (closed) return
    const snapshot = normalizeVision(payload, total)
    if (!snapshot) return
    // v2 用 sessionId + revision 去重：灯位变化也会涨 revision，不能只看 step
    if (snapshot.protocol === 2 && snapshot.sessionId) {
      if (snapshot.sessionId === lastSession && snapshot.revision <= lastRevision) return
      if (snapshot.sessionId !== lastSession) {
        lastSession = snapshot.sessionId
        lastRevision = -1
      }
      lastRevision = snapshot.revision
    }
    // 旧协议：同一 step 的重复消息不重复上报，避免界面抖动
    if (snapshot.protocol === 1 && snapshot.step === lastStep && snapshot.stable) return
    lastStep = snapshot.step
    onSnapshot(snapshot)
  }

  const loop = () => {
    if (closed) return
    if (isWs(options.endpoint)) {
      onStatus('connecting')
      try {
        socket = new WebSocket(options.endpoint)
      } catch (err) {
        onStatus('error', String(err).slice(0, 120))
        schedule()
        return
      }
      socket.onopen = () => {
        retry = 0
        onStatus('online')
        try {
          socket?.send(JSON.stringify({ type: 'handshake', protocolVersion: 2, modelId }))
          socket?.send(JSON.stringify({ type: 'sync_request', protocolVersion: 2, modelId }))
        } catch {
          /* 对方不要求握手就算了 */
        }
        if (heartbeat) window.clearInterval(heartbeat)
        heartbeat = window.setInterval(() => {
          try {
            socket?.send(JSON.stringify({ type: 'heartbeat' }))
          } catch {
            /* ignore */
          }
        }, 5000)
      }
      socket.onmessage = (event) => {
        try {
          emit(JSON.parse(String(event.data)))
        } catch {
          /* 非 JSON 消息忽略 */
        }
      }
      socket.onerror = () => onStatus('error')
      socket.onclose = () => {
        socket = null
        if (heartbeat) {
          window.clearInterval(heartbeat)
          heartbeat = undefined
        }
        if (closed) return
        onStatus('error', '连接已断开')
        schedule()
      }
      return
    }

    // HTTP 轮询模式
    onStatus('connecting')
    const tick = async () => {
      if (closed) return
      try {
        const res = await fetch(options.endpoint, { cache: 'no-store' })
        if (!res.ok) throw new Error(String(res.status))
        emit(await res.json())
        retry = 0
        onStatus('online')
      } catch (err) {
        onStatus('error', String(err).slice(0, 120))
      }
      if (!closed) timer = window.setTimeout(tick, intervalMs)
    }
    void tick()
  }

  const schedule = () => {
    if (closed) return
    retry += 1
    const wait = Math.min(10000, 1200 * Math.pow(1.6, Math.min(retry, 6)))
    timer = window.setTimeout(loop, wait)
  }

  loop()

  return {
    close: () => {
      closed = true
      if (timer) window.clearTimeout(timer)
      if (heartbeat) window.clearInterval(heartbeat)
      if (socket) {
        try {
          socket.close()
        } catch {
          /* ignore */
        }
      }
    },
  }
}

/* ---------------- React 侧封装 ---------------- */

export interface VisionState {
  status: VisionStatus
  detail: string
  snapshot: VisionSnapshot | null
  /** 最近 12 条原始消息，联调用 */
  log: Array<{ at: number; text: string }>
}

export function readVisionEndpoint(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('vision')
    if (fromUrl) {
      localStorage.setItem(DEFAULT_VISION_ENDPOINT_KEY, fromUrl)
      return fromUrl
    }
    return localStorage.getItem(DEFAULT_VISION_ENDPOINT_KEY) ?? DEFAULT_VISION_URL
  } catch {
    return DEFAULT_VISION_URL
  }
}

export function writeVisionEndpoint(endpoint: string): void {
  try {
    if (endpoint) localStorage.setItem(DEFAULT_VISION_ENDPOINT_KEY, endpoint)
    else localStorage.removeItem(DEFAULT_VISION_ENDPOINT_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * BuildStage 用这个 hook 接识别。
 * 不传 enabled 或 endpoint 为空时完全不连接（保持原来的预制流程）。
 */
export function useVision(options: {
  endpoint: string
  enabled: boolean
  total?: number
  /** v2 握手用的模型 id */
  modelId?: string
  onSnapshot?: (snapshot: VisionSnapshot) => void
}) {
  const { endpoint, enabled, total = 4, modelId, onSnapshot } = options
  const [state, setState] = useState<VisionState>({
    status: 'off',
    detail: '',
    snapshot: null,
    log: [],
  })

  const snapshotRef = useRef(onSnapshot)
  useEffect(() => {
    snapshotRef.current = onSnapshot
  }, [onSnapshot])

  useEffect(() => {
    if (!enabled || !endpoint) {
      setState((prev) => ({ ...prev, status: 'off', detail: '', log: [] }))
      return
    }
    const handle = connectVision(
      { endpoint, total, modelId },
      (snapshot) => {
        setState((prev) => ({
          ...prev,
          snapshot,
          log: [{ at: snapshot.at, text: JSON.stringify(snapshot.raw).slice(0, 500) }, ...prev.log].slice(0, 12),
        }))
        snapshotRef.current?.(snapshot)
      },
      (status, detail) => {
        setState((prev) => ({ ...prev, status, detail: detail ?? '' }))
      },
    )
    return () => handle.close()
  }, [enabled, endpoint, total, modelId])

  return state
}
