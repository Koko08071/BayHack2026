/**
 * 内置 AI 接入层（OpenAI-Next 聚合平台）
 *
 * 实测可用（2026-12-19）：
 *   文本对话   gpt-4.1-mini / gpt-4.1-nano
 *   语音识别   whisper-1（中文实测 100% 准确）
 *   语音合成   tts-1
 *   文生视频   doubao-seedance-2-0-fast-260128（5 秒 480p 出片约 2 分钟）
 *
 * 注意：
 *   - 站点 CORS 全开（Access-Control-Allow-Origin: *），网页内直接 fetch 即可，无需原生 HTTP 插件。
 *   - 视频是「提交任务 → 轮询 → 下载」三步，不是同步返回。
 *   - 视频查询必须带 ?include_content=true，否则拿不到 video_url。
 *   - 视频模型同一时间只允许 1 个任务在跑，超了会返回 video_in_flight_limit。
 *   - 成片地址是相对路径（/v1/video-objects/...），下载时要拼回站点域名并带 Authorization 头。
 */

const HOST = 'https://api.openai-next.com'
const V1 = HOST + '/v1'
const API_KEY = (window as Window & { __matterAI?: string }).__matterAI || ''

export const AI = {
  host: HOST,
  baseUrl: V1,
  key: API_KEY,
  /** 常用模型 id，可被调用方覆盖 */
  models: {
    chat: 'gpt-4.1-mini',
    chatFast: 'gpt-4.1-nano',
    chatTop: 'gpt-6.3-astra',
    asr: 'whisper-1',
    tts: 'tts-1',
    video: 'doubao-seedance-2-0-fast-260128',
    videoTop: 'doubao-seedance-2-5-260628',
    videoAlt: 'muse-video-2.0',
    /** 多模态语音识别：走 chat 分组，实测比 whisper 稳定得多 */
    omniAsr: 'qwen3-omni-flash',
  },
}

type Json = Record<string, unknown>

const RETRY_STATUS = [429, 500, 502, 503, 504]
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * 统一请求入口。平台上游会间歇性饱和（429 upstream_rate_limit），
 * 所以对 429/5xx 做指数退避重试，默认最多 4 次。
 */
async function api(path: string, init: RequestInit = {}, retries = 4): Promise<Response> {
  const headers = new Headers(init.headers ?? {})
  headers.set('Authorization', 'Bearer ' + API_KEY)
  let lastError: Error | null = null
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res: Response
    try {
      res = await fetch(V1 + path, { ...init, headers })
    } catch (e) {
      // 跨域预检失败、断网、网关错误页缺 CORS 头都会走到这里，属瞬时故障，退避重试
      lastError = new Error('AI ' + path + ' 网络错误: ' + String(e).slice(0, 200))
      if (attempt === retries) throw lastError
      await sleep(700 * Math.pow(2, attempt) + Math.random() * 500)
      continue
    }
    if (res.ok) return res
    const detail = await res.text().catch(() => '')
    lastError = new Error('AI ' + path + ' ' + res.status + ': ' + detail.slice(0, 300))
    if (!RETRY_STATUS.includes(res.status) || attempt === retries) throw lastError
    await sleep(700 * Math.pow(2, attempt) + Math.random() * 500)
  }
  throw lastError ?? new Error('AI ' + path + ' 请求失败')
}

/** language 只认 ISO-639-1 两字母代码，传 zh-CN / zh_CN 会 400，这里统一收敛 */
function normLang(lang?: string): string | undefined {
  if (!lang) return undefined
  const hit = /^([a-zA-Z]{2})/.exec(lang.trim())
  return hit ? hit[1].toLowerCase() : undefined
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 文本对话，返回纯文本 */
export async function aiChat(messages: ChatMessage[], opts: { model?: string; temperature?: number; maxTokens?: number; json?: boolean } = {}): Promise<string> {
  const body: Json = {
    model: opts.model ?? AI.models.chat,
    messages,
    temperature: opts.temperature ?? 0.7,
  }
  if (opts.maxTokens) body.max_tokens = opts.maxTokens
  if (opts.json) body.response_format = { type: 'json_object' }
  const res = await api('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return json.choices?.[0]?.message?.content ?? ''
}

/** 多模态内容片段：一段文字或一张图（图用 data URL） */
export interface RichPart {
  type: 'text' | 'image_url'
  text?: string
  image_url?: { url: string }
}

export interface RichMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | RichPart[]
}

/**
 * 多模态对话：content 可以是「文字 + 图片」数组，返回纯文本。
 * 带超时 —— chat 上游挂了不能让演示停在转圈上，超时就抛，由调用方兜底。
 */
export async function aiChatRich(
  messages: RichMessage[],
  opts: { model?: string; temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
  const body: Json = {
    model: opts.model ?? AI.models.chatTop,
    messages,
    temperature: opts.temperature ?? 0.7,
  }
  if (opts.maxTokens) body.max_tokens = opts.maxTokens
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 30000)
  try {
    const res = await api('/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    return json.choices?.[0]?.message?.content ?? ''
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * 按「最好的先用」的顺序试模型，一个不行换下一个，全挂才抛错。
 * 现场网络不稳时别让单个模型 429 把整条演示链路拖死。
 */
export async function aiChatBest(
  messages: RichMessage[],
  opts: { models?: string[]; temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
  const list = opts.models ?? [AI.models.chatTop, 'gpt-6.2-astra', 'gpt-5.6-sol', AI.models.chat]
  let lastError: unknown = null
  for (const model of list) {
    try {
      const text = await aiChatRich(messages, { ...opts, model })
      if (text.trim()) return text.trim()
    } catch (err) {
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('AI 调用失败')
}

/**
 * 生图：按文字描述出一张成品建模图，返回图片地址（外链，演示期间可用）。
 * 实测 gpt-image-2.6 约 15 秒出图；失败由调用方吞掉，不影响文字方案。
 */
export async function aiImage(
  prompt: string,
  opts: { model?: string; size?: string; timeoutMs?: number } = {},
): Promise<string> {
  const body: Json = { model: opts.model ?? 'gpt-image-2.6', prompt, n: 1 }
  if (opts.size) body.size = opts.size
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 90000)
  try {
    const res = await api('/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const json = (await res.json()) as { data?: { url?: string; b64_json?: string }[] }
    const first = json.data?.[0]
    if (first?.url) return first.url
    if (first?.b64_json) return 'data:image/png;base64,' + first.b64_json
    throw new Error('生图未返回图片')
  } finally {
    window.clearTimeout(timer)
  }
}

/** 按 MIME 推断音频扩展名，平台会按文件名判断格式，名字对不上可能解析失败 */
function extOf(type: string): string {
  const t = (type || '').toLowerCase()
  if (t.includes('webm')) return 'webm'
  if (t.includes('mp4') || t.includes('m4a') || t.includes('aac')) return 'm4a'
  if (t.includes('wav')) return 'wav'
  if (t.includes('ogg')) return 'ogg'
  if (t.includes('mpeg') || t.includes('mp3')) return 'mp3'
  return 'bin'
}

/**
 * 语音识别：传录音 Blob（webm/mp4/wav/mp3 均可），返回文字。
 * language 传 zh / en 这类两字母码；传 zh-CN 会被自动收敛成 zh。
 * 平台音频分组会间歇性饱和（429），内部已做退避重试。
 */
export async function aiTranscribe(audio: Blob, opts: { model?: string; language?: string; prompt?: string; filename?: string } = {}): Promise<string> {
  const form = new FormData()
  form.append('file', audio, opts.filename ?? 'audio.' + extOf(audio.type))
  form.append('model', opts.model ?? AI.models.asr)
  const lang = normLang(opts.language)
  if (lang) form.append('language', lang)
  if (opts.prompt) form.append('prompt', opts.prompt)
  const res = await api('/audio/transcriptions', { method: 'POST', body: form })
  const json = (await res.json()) as { text?: string }
  return json.text ?? ''
}

/** 语音合成：传文字，返回音频 Blob（mp3） */
export async function aiSpeak(text: string, opts: { voice?: string; model?: string; speed?: number } = {}): Promise<Blob> {
  const res = await api('/audio/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: opts.model ?? AI.models.tts,
      input: text,
      voice: opts.voice ?? 'alloy',
      speed: opts.speed ?? 1,
    }),
  })
  return res.blob()
}

export interface VideoTask {
  id: string
  status: string
  progress: number
  videoUrl: string | null
}

function parseVideo(json: Json): VideoTask {
  const content = (json.content ?? {}) as { video_url?: string }
  const url =
    content.video_url ??
    (json.video_url as string) ??
    (json.result_url as string) ??
    (json.url as string) ??
    null
  return {
    id: String(json.id ?? ''),
    status: String(json.status ?? 'unknown'),
    progress: Number(json.progress ?? 0),
    videoUrl: url,
  }
}

/** 提交文生视频任务，返回任务 id */
export async function aiVideoCreate(prompt: string, opts: { model?: string; ratio?: string; duration?: number } = {}): Promise<string> {
  const body: Json = {
    model: opts.model ?? AI.models.video,
    prompt,
  }
  if (opts.ratio) body.ratio = opts.ratio
  if (opts.duration) body.duration = opts.duration
  const res = await api('/video/generations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = (await res.json()) as Json
  if (json.error || (json.code && json.type === 'task_error')) {
    throw new Error('视频提交失败: ' + JSON.stringify(json).slice(0, 300))
  }
  const id = json.id
  if (!id) throw new Error('视频提交未返回 id: ' + JSON.stringify(json).slice(0, 300))
  return String(id)
}

/** 查询单个视频任务状态（include_content 必须带上，否则拿不到成片地址） */
export async function aiVideoStatus(id: string): Promise<VideoTask> {
  // 轮询是幂等 GET，用 1 次重试快速失败，更长的等待交给调用方轮询循环
  const res = await api('/video/generations/' + encodeURIComponent(id) + '?include_content=true', {}, 1)
  return parseVideo((await res.json()) as Json)
}

/** 下载成片：接受相对路径或绝对地址，返回视频 Blob */
export async function aiVideoDownload(videoUrl: string): Promise<Blob> {
  const url = videoUrl.startsWith('http') ? videoUrl : HOST + videoUrl
  const res = url.startsWith(V1)
    ? await api(url.slice(V1.length), { method: 'GET' }, 3)
    : await fetch(url, new URL(url).origin === HOST ? { headers: { Authorization: 'Bearer ' + API_KEY } } : {})
  if (!res.ok) throw new Error('视频下载失败 ' + res.status)
  return res.blob()
}

export interface VideoProgress {
  status: string
  progress: number
}

/** 提交并等待出片，onProgress 可用来驱动界面上的进度提示 */
export async function aiVideoGenerate(
  prompt: string,
  opts: { model?: string; ratio?: string; duration?: number; intervalMs?: number; timeoutMs?: number; onProgress?: (p: VideoProgress) => void } = {},
): Promise<Blob> {
  const { intervalMs = 3000, timeoutMs = 300000, onProgress } = opts
  const id = await aiVideoCreate(prompt, opts)
  const deadline = Date.now() + timeoutMs
  let netFails = 0
  for (;;) {
    await new Promise<void>((r) => setTimeout(r, intervalMs))
    let task: VideoTask
    try {
      task = await aiVideoStatus(id)
      netFails = 0
    } catch (e) {
      // 轮询途中会偶发跨域/网关错误，不该让整段视频白跑，连续失败超阈值才放弃
      netFails++
      if (netFails > 8) throw new Error('查询视频状态连续失败: ' + String(e).slice(0, 200))
      if (Date.now() > deadline) throw new Error('视频生成超时')
      continue
    }
    onProgress?.({ status: task.status, progress: task.progress })
    // 注意：状态先变 completed/succeeded，content 里的成片地址可能晚几秒才填上，
    // 所以这里必须等到 videoUrl 有值才算真正完成。
    if (task.status === 'completed' || task.status === 'succeeded') {
      if (task.videoUrl) return aiVideoDownload(task.videoUrl)
      continue
    }
    if (task.status === 'failed' || task.status === 'error') {
      throw new Error('视频生成失败: ' + task.status)
    }
    if (Date.now() > deadline) throw new Error('视频生成超时')
  }
}

/** 录音：拿到麦克风流并开始录制，返回停止函数（产出 Blob） */
export async function aiRecord(): Promise<{ stop: () => Promise<Blob> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  const mimeType = types.find((t) => (window as unknown as { MediaRecorder: typeof MediaRecorder }).MediaRecorder.isTypeSupported(t))
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
  recorder.start()
  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
        }
        recorder.stop()
      }),
  }
}

/**
 * 把任意录音 Blob 解码并重采样成单声道 WAV。
 * 手机一录就是 webm/opus，qwen3-omni 更认 wav；8kHz 足够语音识别，体积也小（10 秒约 160KB）。
 */
export async function blobToWav(blob: Blob, sampleRate = 8000): Promise<Blob> {
  const ab = await blob.arrayBuffer()
  const AudioCtx = window.AudioContext
  const ac = new AudioCtx()
  let decoded: AudioBuffer
  try {
    decoded = await ac.decodeAudioData(ab)
  } finally {
    void ac.close()
  }
  const len = Math.max(1, Math.ceil(decoded.duration * sampleRate))
  const off = new OfflineAudioContext(1, len, sampleRate)
  const src = off.createBufferSource()
  src.buffer = decoded
  src.connect(off.destination)
  src.start(0)
  const rendered = await off.startRendering()
  const pcm = rendered.getChannelData(0)
  const buf = new ArrayBuffer(44 + pcm.length * 2)
  const dv = new DataView(buf)
  const str = (offset: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(offset + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE')
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
  dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true)
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true)
  str(36, 'data'); dv.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]))
    dv.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([buf], { type: 'audio/wav' })
}

/**
 * 多模态语音识别：录音 → WAV → data URI → qwen3-omni-flash 走 /chat/completions。
 * 注意 input_audio.data 必须是带 `data:audio/wav;base64,` 前缀的 data URI，纯 base64 会 400。
 * 实测：1.8 秒短句约 4 秒返回；音频越长越慢。
 */
export async function aiTranscribeOmni(
  audio: Blob,
  opts: { model?: string; sampleRate?: number; prompt?: string } = {},
): Promise<string> {
  const wav = await blobToWav(audio, opts.sampleRate ?? 8000)
  const dataUri = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(wav)
  })
  const res = await api('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: opts.model ?? AI.models.omniAsr,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: opts.prompt ?? '把这段语音原样转成文字，只输出文字内容，不要任何解释。' },
            { type: 'input_audio', input_audio: { data: dataUri, format: 'wav' } },
          ],
        },
      ],
      max_tokens: 200,
    }),
  })
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
  return (json.choices?.[0]?.message?.content ?? '').trim()
}

export interface RecordOptions {
  /** 说完后静音多久算说完，默认 1300ms */
  silenceMs?: number
  /** 最长录多久，默认 10s */
  maxMs?: number
  /** RMS 阈值，默认 0.02 */
  threshold?: number
  onLevel?: (rms: number) => void
  onSpeech?: () => void
}

/**
 * 录音到「用户说完」为止：先等开口，开口后静音超过 silenceMs 就停；一直不说话则到 maxMs 停。
 */
export async function aiRecordUntilSilence(opts: RecordOptions = {}): Promise<Blob> {
  const { silenceMs = 1300, maxMs = 10000, threshold = 0.02 } = opts
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const ctx = new AudioContext()
  const source = ctx.createMediaStreamSource(stream)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  source.connect(analyser)
  const data = new Uint8Array(analyser.fftSize)
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t))
  const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: BlobPart[] = []
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
  rec.start()
  const started = Date.now()
  let spokeAt = 0
  let lastLoud = 0
  await new Promise<void>((resolve) => {
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v }
      const rms = Math.sqrt(sum / data.length)
      opts.onLevel?.(rms)
      const now = Date.now()
      if (rms > threshold) {
        if (!spokeAt) { spokeAt = now; opts.onSpeech?.() }
        lastLoud = now
      }
      const done = (spokeAt > 0 && now - lastLoud > silenceMs) || now - started > maxMs
      if (done) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const blob = await new Promise<Blob>((resolve) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
    try { rec.stop() } catch { resolve(new Blob(chunks, { type: 'audio/webm' })) }
  })
  try { source.disconnect() } catch { /* ignore */ }
  stream.getTracks().forEach((t) => t.stop())
  void ctx.close()
  return blob
}
