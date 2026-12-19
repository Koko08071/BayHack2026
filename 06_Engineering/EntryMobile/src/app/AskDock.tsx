import { useCallback, useEffect, useRef, useState } from 'react'
import { aiSpeak, aiText, aiTranscribe, recordUntilStop, type Turn } from '../services/ai'
import './ask.css'

export interface AskCommandResult {
  /** 直接回复用户的话（可选） */
  reply?: string
  /** 页面要执行的动作，例如 next / again / done */
  action?: string
}

export interface AskDockProps {
  /** 抽屉标题，例如「问小搭 · 第 1 步 装入双轴」 */
  title: string
  /** 系统提示：当前作品、当前步骤、可做什么 */
  context: string
  /** 开屏建议问题 */
  quick?: string[]
  /** 页面自己先处理一句话；返回 null 表示交给模型 */
  onCommand?: (text: string) => AskCommandResult | null
  /** 浮动按钮位置偏移（px），避免压住底部操作条 */
  offset?: number
}

interface Msg {
  id: string
  role: 'user' | 'assistant'
  text: string
}

let seq = 0

/** 没有网络时的固定回复：仍然围绕当前场景答，不让用户觉得失灵 */
function localFallback(text: string): string {
  const t = text.replace(/\s/g, '')
  if (/(看不清|挡住|遮住|看不见)/.test(t)) {
    return '把手移开一点，我们一起看一下。挡住的位置我不猜，等你让出视线。'
  }
  if (/(找不到|在哪|哪个盘|哪里拿)/.test(t)) {
    return '看台面上亮着的那一片盘，件就在里面。灯只提示去哪个盘，拿到手还要照图核对形状和朝向。'
  }
  if (/(再看|重看|再讲|再来一遍)/.test(t)) {
    return '好，我们再看一遍这一步：先确认件的样子和数量，再对准位置放下去。'
  }
  if (/(合盖|可以装|装好了吗|下一步|继续)/.test(t)) {
    return '先核对这一步该看的点：两个孔都有轴、朝向一致。确认好了再进入下一步。'
  }
  if (/(漏|少|缺)/.test(t)) {
    return '先别往下走。回到上一步的核对项，把缺的那件补上；缺哪件我可以帮你对照清单。'
  }
  return '我在。你可以问我这一步装在哪、要不要合盖，或者让我再看一遍。'
}

/**
 * 「问小搭」：底部浮起的对话入口。
 * 装配、拆解、复装、场景共创都复用同一个组件，只换 context。
 */
export function AskDock({ title, context, quick = [], onCommand, offset = 96 }: AskDockProps) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [notice, setNotice] = useState('')
  const [speakOn, setSpeakOn] = useState(true)

  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const recRef = useRef<{ stop: () => Promise<Blob>; cancel: () => void } | null>(null)
  const aliveRef = useRef(true)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speakOnRef = useRef(true)
  const speakRef = useRef<(text: string) => void>(() => {})

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      recRef.current?.cancel()
      recRef.current = null
      try {
        audioRef.current?.pause()
      } catch {
        /* ignore */
      }
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    speakRef.current = (text: string) => {
      void (async () => {
        if (!aliveRef.current) return
        try {
          audioRef.current?.pause()
        } catch {
          /* ignore */
        }
        const url = await aiSpeak(text)
        if (!url || !aliveRef.current) {
          if (url) URL.revokeObjectURL(url)
          return
        }
        const audio = new Audio(url)
        audioRef.current = audio
        const release = () => {
          URL.revokeObjectURL(url)
          if (audioRef.current === audio) audioRef.current = null
        }
        audio.onended = release
        audio.onerror = release
        try {
          await audio.play()
        } catch {
          release()
        }
      })()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const raf = requestAnimationFrame(() => {
      logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(raf)
  }, [messages, pending, open])

  const push = useCallback((role: Msg['role'], body: string) => {
    seq += 1
    setMessages((prev) => [...prev, { id: 'a' + seq, role, text: body }])
  }, [])

  const send = useCallback(
    async (raw: string) => {
      const value = raw.trim()
      if (!value || pending) return
      setText('')
      push('user', value)
      setPending(true)
      const handled = onCommand?.(value) ?? null
      let reply = handled?.reply ?? ''
      if (!reply) {
        const history: Turn[] = messages.slice(-6).map((m) => ({ role: m.role, content: m.text }))
        reply = await aiText(
          [{ role: 'system', content: context }, ...history, { role: 'user', content: value }],
          '',
          { timeoutMs: 11000, temperature: 0.6 },
        )
      }
      if (!reply) reply = localFallback(value)
      if (!aliveRef.current) return
      push('assistant', reply)
      setPending(false)
      if (speakOnRef.current) speakRef.current(reply)
    },
    [context, messages, onCommand, pending, push],
  )

  const startRecord = useCallback(async () => {
    if (recording) return
    setNotice('')
    try {
      recRef.current = await recordUntilStop(9000)
      setRecording(true)
    } catch {
      setNotice('麦克风没有打开，可以直接打字')
    }
  }, [recording])

  const stopRecord = useCallback(async () => {
    const rec = recRef.current
    if (!rec) return
    recRef.current = null
    setRecording(false)
    const blob = await rec.stop()
    if (blob.size < 1200) {
      setNotice('没听清，再说一次')
      return
    }
    setNotice('正在听写…')
    const heard = await aiTranscribe(blob)
    setNotice('')
    if (!aliveRef.current) return
    if (!heard) {
      setNotice('网络听写不可用，可以直接打字')
      return
    }
    void send(heard)
  }, [send])

  return (
    <>
      {!open ? (
        <button
          type="button"
          className="ask-fab"
          style={{ bottom: `calc(var(--safe-bottom) + ${offset}px)` }}
          onClick={() => setOpen(true)}
          aria-label="问小搭"
        >
          <span className="ask-fab__dot" aria-hidden="true" />
          问小搭
        </button>
      ) : null}

      {open ? (
        <div className="ask-layer" role="dialog" aria-modal="true" aria-label={title}>
          <div className="ask-backdrop" onClick={() => setOpen(false)} />
          <section className="ask-sheet">
            <div className="ask-sheet__grab" aria-hidden="true" />
            <header className="ask-sheet__head">
              <span className="ask-sheet__title">{title}</span>
              <div className="ask-sheet__tools">
                <button
                  type="button"
                  className={'ask-sheet__speak' + (speakOn ? ' is-on' : '')}
                  aria-pressed={speakOn}
                  aria-label={speakOn ? '关闭语音播报' : '打开语音播报'}
                  onClick={() => {
                    const next = !speakOn
                    setSpeakOn(next)
                    speakOnRef.current = next
                    if (!next) {
                      try {
                        audioRef.current?.pause()
                      } catch {
                        /* ignore */
                      }
                    }
                  }}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 9.6h3.2L12 5.6v12.8L7.2 14.4H4Z" />
                    <path d="M15.6 8.8a4.4 4.4 0 0 1 0 6.4M18 6.6a7.6 7.6 0 0 1 0 10.8" />
                  </svg>
                </button>
                <button type="button" className="ask-sheet__close" onClick={() => setOpen(false)} aria-label="收起">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            </header>

            <div className="ask-log" ref={logRef}>
              {messages.length === 0 ? (
                <div className="ask-hint">
                  <p>正在做的时候随时可以问我。比如：</p>
                  <div className="ask-quick">
                    {quick.map((q) => (
                      <button key={q} type="button" className="ask-quick__item" onClick={() => void send(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {messages.map((m) => (
                <div key={m.id} className={'ask-msg ask-msg--' + m.role}>
                  <p>{m.text}</p>
                </div>
              ))}

              {pending ? (
                <div className="ask-typing" role="status">
                  <i /><i /><i /><span className="sr-only">小搭正在回答</span>
                </div>
              ) : null}
            </div>

            {notice ? <p className="ask-notice">{notice}</p> : null}

            <form
              className="ask-form"
              onSubmit={(event) => {
                event.preventDefault()
                void send(text)
              }}
            >
              <div className="ask-field">
                <input
                  ref={inputRef}
                  className="ask-input"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="问一句，或按住右边说话"
                  aria-label="输入问题"
                  enterKeyHint="send"
                  autoComplete="off"
                />
                <button
                  type="button"
                  className={'ask-mic' + (recording ? ' is-on' : '')}
                  onPointerDown={() => void startRecord()}
                  onPointerUp={() => void stopRecord()}
                  onPointerCancel={() => void stopRecord()}
                  aria-label="按住说话"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
                    <rect x="9.2" y="3.4" width="5.6" height="10.2" rx="2.8" />
                    <path d="M6.4 11.6a5.6 5.6 0 0 0 11.2 0M12 17.4V21" />
                  </svg>
                </button>
                <button type="submit" className="ask-send" disabled={!text.trim() || pending} aria-label="发送">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 19V5M6 11l6-6 6 6" />
                  </svg>
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  )
}
