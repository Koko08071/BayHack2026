import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'

/** 系统语音识别封装：Android 走 android.speech.SpeechRecognizer（无 GMS 也能用，取决于 ROM 是否注册 RecognitionService）。 */

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/** 部分插件方法（stop）成功时不 resolve，必须自己兜底超时，否则调用链会永久挂起。 */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p.catch(() => undefined), sleep(ms).then(() => undefined)]) as Promise<T | undefined>
}

export type MicState = 'idle' | 'listening' | 'error'

let availableCache: boolean | null = null

export async function voiceAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  if (availableCache !== null) return availableCache
  try {
    const r = await withTimeout(SpeechRecognition.available(), 1500)
    availableCache = !!r?.available
  } catch {
    availableCache = false
  }
  return availableCache
}

export async function ensureMic(): Promise<boolean> {
  try {
    const st = await withTimeout(SpeechRecognition.checkPermissions(), 1500)
    if (st?.speechRecognition === 'granted') return true
    const req = await withTimeout(SpeechRecognition.requestPermissions(), 20000)
    return req?.speechRecognition === 'granted'
  } catch {
    return false
  }
}

export interface ListenOptions {
  /** 命中词表 */
  pattern: RegExp
  /** 单次识别总时长 */
  timeoutMs?: number
  /** 识别到的中间文本，供 UI 显示 */
  onPartial?: (text: string) => void
  /** 取消 */
  signal?: { stopped: boolean }
}

/**
 * 监听一轮：系统识别器是「开启 → 说完 → 结束」的一次性模型。
 * 注意：插件在 partialResults:true 时 start() 会立刻 resolve，必须自己等一段固定时间，
 * 千万不能在 start 返回后马上重启，否则识别器会被反复 destroy，永远听不到人说话。
 */
export async function listenOnce(opts: ListenOptions): Promise<string | null> {
  const { pattern, timeoutMs = 12000, onPartial, signal } = opts
  let hit: string | null = null
  let handle: { remove: () => Promise<void> } | null = null
  const deadline = Date.now() + timeoutMs
  try {
    handle = await SpeechRecognition.addListener('partialResults', (d: { matches: string[] }) => {
      const t = (d.matches ?? []).join(' ')
      if (!t) return
      onPartial?.(t)
      if (pattern.test(t)) hit = t
    })
    while (Date.now() < deadline && !hit && !signal?.stopped) {
      try { await withTimeout(SpeechRecognition.stop(), 400) } catch { /* ignore */ }
      await sleep(140)
      try {
        await withTimeout(
          SpeechRecognition.start({
            language: 'zh-CN',
            maxResults: 3,
            partialResults: true,
            popup: false,
          }),
          1500,
        )
      } catch {
        /* 识别器忙时等下一轮 */
      }
      // 这一轮必须给足时间让人把话说完（识别服务本身也要几百毫秒）
      const t0 = Date.now()
      const round = Math.min(4500, Math.max(800, deadline - Date.now()))
      while (Date.now() - t0 < round && !hit && !signal?.stopped) {
        await sleep(120)
      }
    }
  } catch {
    /* 识别器异常：当作没听到 */
  } finally {
    try { await handle?.remove() } catch { /* ignore */ }
    try { await withTimeout(SpeechRecognition.stop(), 400) } catch { /* ignore */ }
  }
  return hit
}

/** 长时间等待一句话：每轮 listenOnce 未命中就继续，直到命中或超时。 */
export async function waitForCommand(
  pattern: RegExp,
  opts: { totalMs?: number; onPartial?: (text: string) => void; signal?: { stopped: boolean } } = {},
): Promise<string | null> {
  const { totalMs = 90000, onPartial, signal } = opts
  const deadline = Date.now() + totalMs
  while (Date.now() < deadline) {
    if (signal?.stopped) return null
    const got = await listenOnce({
      pattern,
      timeoutMs: Math.min(10000, Math.max(2500, deadline - Date.now())),
      onPartial,
      signal,
    })
    if (got) return got
    if (signal?.stopped) return null
    await sleep(150)
  }
  return null
}