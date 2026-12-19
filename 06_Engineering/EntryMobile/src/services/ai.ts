/**
 * 小搭的 AI 接入层（浏览器直连）。
 *
 * 设计原则（路演优先）：
 *  1. 所有调用都有超时与兜底 —— 网络断了也必须给出可用结果，不能卡住演示。
 *  2. 结构化输出优先：需要驱动界面的回答一律要求 JSON，解析失败再退回本地规则。
 *  3. 不阻塞导航：调用方拿到 fallback 也能继续走完流程。
 */

import { AI, aiTranscribeOmni } from '../ai'

export interface Turn {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 供界面显示的小状态 */
export const aiStatus = {
  online: Boolean(AI.key),
  lastError: '',
  lastLatency: 0,
}

function headers(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + AI.key,
  }
}

async function post(body: unknown, timeoutMs: number): Promise<unknown> {
  const started = performance.now()
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(AI.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new Error(`${res.status} ${detail.slice(0, 160)}`)
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    aiStatus.online = true
    aiStatus.lastError = ''
    aiStatus.lastLatency = Math.round(performance.now() - started)
    return json.choices?.[0]?.message?.content ?? ''
  } catch (err) {
    aiStatus.online = false
    aiStatus.lastError = String(err).slice(0, 200)
    throw err
  } finally {
    window.clearTimeout(timer)
  }
}

function stripFence(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  return (fenced ? fenced[1] : text).trim()
}

/** 纯文本对话，失败返回 fallback */
export async function aiText(
  turns: Turn[],
  fallback: string,
  opts: { model?: string; temperature?: number; timeoutMs?: number } = {},
): Promise<string> {
  try {
    const raw = await post(
      {
        model: opts.model ?? AI.models.chatFast,
        messages: turns,
        temperature: opts.temperature ?? 0.7,
        max_tokens: 400,
      },
      opts.timeoutMs ?? 12000,
    )
    const text = String(raw || '').trim()
    return text || fallback
  } catch {
    return fallback
  }
}

/** 结构化对话：要求模型只输出 JSON，解析失败返回 fallback */
export async function aiJson<T>(
  turns: Turn[],
  fallback: T,
  opts: { model?: string; temperature?: number; timeoutMs?: number } = {},
): Promise<T> {
  try {
    const raw = await post(
      {
        model: opts.model ?? AI.models.chatFast,
        messages: turns,
        temperature: opts.temperature ?? 0.4,
        max_tokens: 700,
        response_format: { type: 'json_object' },
      },
      opts.timeoutMs ?? 14000,
    )
    const parsed = JSON.parse(stripFence(String(raw || '{}')))
    return parsed as T
  } catch {
    return fallback
  }
}

/** 看图：传入若干 dataURL + 问题，要求返回 JSON */
export async function aiVisionJson<T>(
  images: string[],
  prompt: string,
  fallback: T,
  opts: { model?: string; timeoutMs?: number } = {},
): Promise<T> {
  const content = [
    { type: 'text', text: prompt },
    ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
  ]
  try {
    const raw = await post(
      {
        model: opts.model ?? AI.models.chat,
        messages: [{ role: 'user', content }],
        temperature: 0.2,
        max_tokens: 600,
      },
      opts.timeoutMs ?? 20000,
    )
    return JSON.parse(stripFence(String(raw || '{}'))) as T
  } catch {
    return fallback
  }
}

function audioExt(type: string): string {
  const t = (type || '').toLowerCase()
  if (t.includes('webm')) return 'webm'
  if (t.includes('mp4') || t.includes('m4a') || t.includes('aac')) return 'm4a'
  if (t.includes('wav')) return 'wav'
  if (t.includes('ogg')) return 'ogg'
  return 'mp3'
}

/** 语音转文字：失败返回空串，由调用方决定是否提示重说 */
export async function aiTranscribe(audio: Blob, timeoutMs = 16000): Promise<string> {
  // 多模态转写优先：whisper 所在的音频分组经常 429，模型转写更稳，现场演示用这条
  try {
    const omni = await Promise.race([
      aiTranscribeOmni(audio, { sampleRate: 16000 }),
      new Promise<string>((resolve) => window.setTimeout(() => resolve(''), timeoutMs + 6000)),
    ])
    if (omni) return omni
  } catch {
    /* 多模态失败再走下面的 whisper */
  }
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const form = new FormData()
    form.append('file', audio, 'audio.' + audioExt(audio.type))
    form.append('model', AI.models.asr)
    form.append('language', 'zh')
    const res = await fetch(AI.baseUrl + '/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + AI.key },
      body: form,
      signal: controller.signal,
    })
    if (!res.ok) return ''
    const json = (await res.json()) as { text?: string }
    return (json.text ?? '').trim()
  } catch {
    return ''
  } finally {
    window.clearTimeout(timer)
  }
}

/** 按住说话：录音直到松手或超时，返回音频 Blob */
export async function recordUntilStop(maxMs = 9000): Promise<{
  stop: () => Promise<Blob>
  cancel: () => void
}> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t))
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  recorder.start()
  const finish = (resolve: (value: Blob) => void) => {
    stream.getTracks().forEach((t) => t.stop())
    resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
  }
  const guard = window.setTimeout(() => {
    try {
      recorder.stop()
    } catch {
      /* ignore */
    }
  }, maxMs)
  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        window.clearTimeout(guard)
        recorder.onstop = () => finish(resolve)
        try {
          recorder.stop()
        } catch {
          finish(resolve)
        }
      }),
    cancel: () => {
      window.clearTimeout(guard)
      try {
        recorder.stop()
      } catch {
        /* ignore */
      }
      stream.getTracks().forEach((t) => t.stop())
    },
  }
}

/**
 * 让小搭出声：返回可直接播放的 objectURL，失败返回 null。
 * 调用方负责在播完 / 组件卸载时 revoke。
 */
/** 平台 TTS 被限流时的现场兜底：交给浏览器自带的语音合成，中文可用、零延迟 */
function browserSpeak(text: string) {
  try {
    const synth = window.speechSynthesis
    if (!synth) return
    const utter = new SpeechSynthesisUtterance(text.slice(0, 220))
    utter.lang = 'zh-CN'
    utter.rate = 1.02
    synth.cancel()
    synth.speak(utter)
  } catch {
    /* 浏览器不支持就算了，界面上的字还在 */
  }
}

export async function aiSpeak(text: string, timeoutMs = 12000): Promise<string | null> {
  const clean = text.trim()
  if (!clean) return null
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(AI.baseUrl + '/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + AI.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: AI.models.tts,
        input: clean.slice(0, 220),
        voice: 'nova',
        speed: 1.02,
      }),
      signal: controller.signal,
    })
    if (!res.ok) {
      browserSpeak(clean)
      return null
    }
    const blob = await res.blob()
    if (blob.size < 400) {
      browserSpeak(clean)
      return null
    }
    return URL.createObjectURL(blob)
  } catch {
    browserSpeak(clean)
    return null
  } finally {
    window.clearTimeout(timer)
  }
}
