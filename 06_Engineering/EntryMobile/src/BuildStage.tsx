import { useCallback, useEffect, useRef, useState } from 'react'
import type { BuildProject } from './projects'
import { ensureMic, voiceAvailable, waitForCommand } from './voice'
import { aiRecordUntilSilence, aiTranscribeOmni, aiVideoGenerate } from './ai'
import './stage.css'

/**
 * 拼搭阶段状态机：
 *   boot      → 初始化（权限、语音）
 *   ask-phone → 播「把手机放进凹槽」，等用户说「我放好了」
 *   ask-parts → 播「把零件放进零件槽」，等用户说「我放好了」
 *   live      → 全屏建模；说「下一步」推进；检测到「完成」按钮即拼装结束
 *   ask-anim  → 播报拼完，录音问「你想看到什么动画」
 *   rendering → 转圈圈，等视频模型出片
 *   playing   → 在模型位置全屏播放生成的动画
 *   done      → 回到模型展示
 */
type Phase = 'boot' | 'ask-phone' | 'ask-parts' | 'live' | 'ask-anim' | 'rendering' | 'playing' | 'done'

/** 确认词表：用户说的是「我放好了」，识别结果可能带标点/同音字 */
const CONFIRM = /(放好|放进去|摆好|好了|可以了|收到)/i
/** 推进词表：说「下一步」进入下一步 */
const NEXT = /(下一步|下一个|继续|往下)/i

/** 视频底图提示词：保证生成的画面和建模是同一个视觉体系（深灰背景 + 产品级打光） */
const VIDEO_BASE =
  '商业产品级 3D 渲染动画，主角是一个灰白色的当代游戏手柄（十字键、双摇杆、ABXY 按键、圆润握把）。' +
  '深灰色渐变背景，柔和棚拍光，镜头运动平稳，质感细腻，高端产品广告风格。'
const VIDEO_DEFAULT = VIDEO_BASE + '手柄缓慢旋转展示，灯光沿表面扫过。'

function buildPrompt(want: string): string {
  const extra = want.trim()
  if (!extra) return VIDEO_DEFAULT
  return VIDEO_BASE + '动画内容：' + extra + '。'
}

interface Props {
  project: BuildProject
  onExit: () => void
}

function readWs(): string {
  try {
    const q = new URLSearchParams(window.location.search).get('ws')
    if (q) return q
    const saved = window.localStorage.getItem('build.ws')
    if (saved) return saved
  } catch { /* ignore */ }
  const g = (window as unknown as { __BUILD_WS__?: string }).__BUILD_WS__
  return typeof g === 'string' ? g : ''
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

export function BuildStage({ project, onExit }: Props) {
  const [phase, setPhase] = useState<Phase>('boot')
  const [micState, setMicState] = useState<'off' | 'listening' | 'unavailable'>('off')
  const [recording, setRecording] = useState(false)
  const [progress, setProgress] = useState(0)
  const [videoUrl, setVideoUrl] = useState('')
  const [userAngle, setUserAngle] = useState<number | null>(null)
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const [wsUrl] = useState(readWs)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const startedRef = useRef(false)
  const confirmRef = useRef<(() => void) | null>(null)
  const completeRef = useRef<(() => void) | null>(null)
  const backHoldRef = useRef<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  /** 页面已退出：所有播报与语音监听立即停，避免退出后还在响、重进时两路声音叠在一起 */
  const abortRef = useRef(false)
  const sigRef = useRef<{ stopped: boolean }>({ stopped: false })

  /* 手机竖着拿时把画面转 90° 显示横屏内容；已经横屏（放凹槽后）就不再转 */
  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])
  const baseAngle = vp.h > vp.w ? 90 : 0
  const angle = userAngle ?? baseAngle

  /**
   * 在 iframe 里找按钮。
   * 注意不能按「可见性」过滤：display.html 的净屏模式把 header/footer 整体隐藏，
   * 按钮的 rect 会变成 0x0、offsetParent 为 null，但元素和 onClick 都还在，JS click 依然生效。
   */
  const findButton = useCallback((label: string): HTMLButtonElement | null => {
    try {
      const doc = iframeRef.current?.contentDocument
      if (!doc) return null
      const list = Array.from(doc.querySelectorAll('button')) as HTMLButtonElement[]
      return list.find((b) => (b.textContent || '').includes(label)) ?? null
    } catch {
      return null
    }
  }, [])

  /** 播放一条预录播报，返回时已播完（或被浏览器拦截） */
  const play = useCallback(async (name: string) => {
    // 先让识别器彻底停下，避免麦克风把自己的播报当成用户说话
    await sleep(220)
    if (abortRef.current) return
    try { audioRef.current?.pause() } catch { /* ignore */ }
    return new Promise<void>((resolve) => {
      const a = new Audio(`./voice/${name}.mp3`)
      a.preload = 'auto'
      audioRef.current = a
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        resolve()
      }
      a.onended = finish
      a.onerror = finish
      const guard = window.setTimeout(finish, 12000)
      a.play().catch(() => { window.clearTimeout(guard); finish() })
    })
  }, [])

  /** 等待一次「我放好了」：语音命中，或用户点屏幕 */
  const waitConfirm = useCallback(async (): Promise<boolean> => {
    if (abortRef.current) return false
    sigRef.current.stopped = false
    const spoken = waitForCommand(CONFIRM, {
      totalMs: 90000,
      signal: sigRef.current,
    }).then((t) => !!t)
    const tapped = new Promise<boolean>((resolve) => { confirmRef.current = () => resolve(true) })
    const ok = await Promise.race([tapped, spoken])
    sigRef.current.stopped = true
    confirmRef.current = null
    if (ok) return true
    if (abortRef.current) return false
    // 90 秒没等到：不催，保持静默等用户点屏幕（点屏幕仍然有效）
    return await new Promise<boolean>((resolve) => { confirmRef.current = () => resolve(true) })
  }, [])

  /** 问用户想看什么动画：录音到静音结束，交给 qwen3-omni 转文字；失败重试一次 */
  const askAnimation = useCallback(async (): Promise<string> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (abortRef.current) return ''
      if (attempt > 0) await play('anim-retry')
      if (abortRef.current) return ''
      await sleep(400)
      let blob: Blob | null = null
      setRecording(true)
      try {
        blob = await aiRecordUntilSilence({ silenceMs: 1300, maxMs: 8000 })
      } catch {
        blob = null
      } finally {
        setRecording(false)
      }
      if (!blob || blob.size < 2000) continue
      try {
        const text = await aiTranscribeOmni(blob)
        const clean = text.replace(/\s/g, '')
        if (clean.length >= 2) return text
      } catch { /* 下一轮重试 */ }
    }
    return ''
  }, [play])

  /* ---------------- 主流程 ---------------- */
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    abortRef.current = false
    let alive = true
    ;(async () => {
      await sleep(450)
      if (!alive) return
      const canHear = (await voiceAvailable()) && (await ensureMic())
      setMicState(canHear ? 'listening' : 'unavailable')

      setPhase('ask-phone')
      await play('put-phone')
      if (!alive) return
      if (!(await waitConfirm())) return

      setPhase('ask-parts')
      await play('place-parts')
      if (!alive) return
      if (!(await waitConfirm())) return

      setPhase('live')
      await play('start')
      if (!alive) return

      // 完成检测：「完成」按钮出现（装配走到第 4 步），或者后端 WS 推 completed
      const finished = new Promise<void>((resolve) => { completeRef.current = () => resolve() })
      const watch = window.setInterval(() => {
        if (!alive) return
        const btn = findButton('完成')
        if (btn) {
          window.clearInterval(watch)
          btn.click()
          completeRef.current?.()
        }
      }, 500)

      // 语音推进：说「下一步」就替用户点一下 iframe 里的下一步
      void (async () => {
        while (alive) {
          const cmd = await waitForCommand(NEXT, { totalMs: 12000, signal: sigRef.current })
          if (!alive) return
          if (sigRef.current.stopped) return
          if (!cmd) continue
          findButton('下一步')?.click()
        }
      })()

      await finished
      window.clearInterval(watch)
      sigRef.current.stopped = true
      if (!alive) return

      // 拼完：播报 + 问动画
      setPhase('ask-anim')
      await play('done-ask')
      if (!alive) return
      const want = await askAnimation()
      if (!alive) return

      // 生成：转圈圈直到出片
      setPhase('rendering')
      setProgress(0)
      await play('anim-wait')
      if (!alive) return
      let blob: Blob | null = null
      try {
        blob = await aiVideoGenerate(buildPrompt(want), {
          onProgress: (p) => { if (alive) setProgress(Math.max(0, Math.min(100, p.progress))) },
        })
      } catch {
        blob = null
      }
      if (!alive) return
      if (!blob) {
        await play('anim-fail')
        setPhase('done')
        return
      }
      setVideoUrl(URL.createObjectURL(blob))
      setPhase('playing')
    })()
    return () => {
      alive = false
      abortRef.current = true
      sigRef.current.stopped = true
      try { audioRef.current?.pause() } catch { /* ignore */ }
    }
    // 只跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ---------------- 后端 WS：拼装完成事件 ---------------- */
  useEffect(() => {
    if (phase !== 'live' || !wsUrl) return
    let closed = false
    let sock: WebSocket | null = null
    const connect = () => {
      if (closed) return
      try { sock = new WebSocket(wsUrl) } catch { window.setTimeout(connect, 2000); return }
      sock.onopen = () => {
        sock?.send(JSON.stringify({ type: 'handshake', protocolVersion: 1, modelId: '19507D' }))
        sock?.send(JSON.stringify({ type: 'sync_request', protocolVersion: 1 }))
      }
      sock.onmessage = (ev) => {
        try {
          const m = JSON.parse(String(ev.data)) as { type?: string }
          if (m?.type === 'completed') completeRef.current?.()
        } catch { /* ignore */ }
      }
      sock.onclose = () => { if (!closed) window.setTimeout(connect, 2000) }
    }
    connect()
    return () => {
      closed = true
      try { sock?.close() } catch { /* ignore */ }
    }
  }, [phase, wsUrl])

  /* ---------------- 返回按钮：短按退出，长按切方向 ---------------- */
  const onBackDown = () => {
    backHoldRef.current = window.setTimeout(() => {
      backHoldRef.current = null
      setUserAngle((a) => (((a ?? baseAngle) + 90) % 360))
    }, 700)
  }
  const onBackUp = () => {
    if (backHoldRef.current === null) return
    window.clearTimeout(backHoldRef.current)
    backHoldRef.current = null
    abortRef.current = true
    sigRef.current.stopped = true
    try { audioRef.current?.pause() } catch { /* ignore */ }
    onExit()
  }

  /**
   * 进入后切到 3D 页自带的「净屏」模式：只留全屏放大的模型，
   * 顶部栏、左侧 STEP 说明、底部进度与按钮全部隐藏。
   */
  const onFrameLoad = useCallback(() => {
    let tries = 0
    const enterQuiet = () => {
      try {
        const doc = iframeRef.current?.contentDocument
        if (!doc) return
        const main = doc.querySelector('main')
        if (main?.classList.contains('project')) return
        const btn = Array.from(doc.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('净屏'),
        )
        if (btn) { btn.click(); return }
      } catch { /* 跨域时忽略 */ }
      if (++tries < 40) window.setTimeout(enterQuiet, 250)
    }
    enterQuiet()
  }, [])

  const iframeSrc = wsUrl
    ? `./display.html?ws=${encodeURIComponent(wsUrl)}`
    : './display.html'

  const rotStyle: React.CSSProperties = {
    width: angle === 90 || angle === 270 ? '100vh' : '100vw',
    height: angle === 90 || angle === 270 ? '100vw' : '100vh',
    transform: `translate(-50%, -50%) rotate(${angle}deg)`,
  }

  return (
    <div className="bs" data-phase={phase} data-model={project.id}>
      <div className="bs__rot" style={rotStyle}>
        <iframe
          ref={iframeRef}
          className="bs__view"
          src={iframeSrc}
          title="三维拼搭引导"
          allow="autoplay"
          onLoad={onFrameLoad}
        />

        <button
          type="button"
          className="bs__back"
          aria-label="返回作品列表（长按切换画面方向）"
          onPointerDown={onBackDown}
          onPointerUp={onBackUp}
          onPointerCancel={() => { if (backHoldRef.current !== null) { window.clearTimeout(backHoldRef.current); backHoldRef.current = null } }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </button>

        {/* 语音状态点（只有一个点，不显示文字） */}
        <div className="bs__mic" data-on={micState === 'listening' ? '1' : micState === 'unavailable' ? 'err' : '0'}>
          <span className="bs__dot" />
        </div>

        {/* 静默兜底：点屏幕 = 我放好了 / 下一步（无文字提示） */}
        {phase === 'ask-phone' || phase === 'ask-parts' ? (
          <div className="bs__tap" onClick={() => confirmRef.current?.()} />
        ) : phase === 'live' ? (
          <div className="bs__tap" onClick={() => findButton('下一步')?.click()} />
        ) : null}

        {/* 正在收音：一圈呼吸的光 */}
        {recording ? <div className="bs__pulse" /> : null}

        {/* 生成中：转圈圈 + 细进度环 */}
        {phase === 'rendering' ? (
          <div className="bs__loading">
            <div className="bs__arc" style={{ ['--p' as string]: String(progress) } as React.CSSProperties} />
            <div className="bs__spin" />
          </div>
        ) : null}

        {/* 成片播放：铺满模型所在的位置 */}
        {videoUrl ? (
          <video
            className="bs__video"
            src={videoUrl}
            autoPlay
            playsInline
            onEnded={() => { setVideoUrl(''); setPhase('done') }}
            onError={() => { setVideoUrl(''); setPhase('done') }}
          />
        ) : null}
      </div>
    </div>
  )
}
