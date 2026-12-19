import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
}

interface CustomChatSheetProps {
  messages: ChatMessage[]
  /** 上一条消息已发出、AI 还没回复（用打字点占位） */
  pending: boolean
  onSend: (text: string) => void
  /** 关闭动画结束后再卸载，避免面板直接消失 */
  onClosed: () => void
}

const CLOSE_MS = 260
const MAX_INPUT_HEIGHT = 120

/**
 * 自定义建模对话面板：从屏幕底部升起（参考 Edge 图片选择弹窗），
 * 内部是干净的单栏对话界面（参考手机版 DeepSeek）。
 * 只负责界面与发送动作，AI 回复由 Home 的占位逻辑决定。
 */
export function CustomChatSheet({ messages, pending, onSend, onClosed }: CustomChatSheetProps) {
  const [text, setText] = useState('')
  const [closing, setClosing] = useState(false)

  const layerRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  const onClosedRef = useRef(onClosed)
  const closingRef = useRef(false)
  const dragRef = useRef<{
    pointerId: number
    startY: number
    startAt: number
    dy: number
    active: boolean
  } | null>(null)

  useEffect(() => {
    onClosedRef.current = onClosed
  }, [onClosed])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = logRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
  }, [])

  const requestClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    const sheet = sheetRef.current
    if (sheet) {
      // 拖拽松手关闭时，让退场动画从手指松开的位置接着往下走，避免先跳回原位
      sheet.style.setProperty('--from-y', Math.round(dragRef.current?.dy ?? 0) + 'px')
      // 先把拖拽留下的 inline transform / transition 清掉，关闭动画才能接上
      sheet.style.transition = ''
      sheet.style.transform = ''
    }
    if (backdropRef.current) backdropRef.current.style.opacity = ''
    setClosing(true)
    closeTimer.current = window.setTimeout(() => onClosedRef.current(), CLOSE_MS)
  }, [])

  /* 打开时锁住页面滚动；关闭后恢复 */
  useEffect(() => {
    const body = document.body
    const previousOverflow = body.style.overflow
    body.style.overflow = 'hidden'
    body.classList.add('has-sheet')

    const raf = requestAnimationFrame(() => sheetRef.current?.focus({ preventScroll: true }))

    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(closeTimer.current)
      body.style.overflow = previousOverflow
      body.classList.remove('has-sheet')
    }
  }, [])

  /* 软键盘：iOS 不会改 layout viewport，用 visualViewport 把面板顶到键盘上方 */
  useEffect(() => {
    const viewport = window.visualViewport
    const update = () => {
      const layer = layerRef.current
      const sheet = sheetRef.current
      if (!layer || !sheet) return
      const layoutHeight = window.innerHeight
      const visualHeight = viewport ? viewport.height : layoutHeight
      const gap = viewport ? Math.max(0, layoutHeight - viewport.height - viewport.offsetTop) : 0
      const keyboardOpen = gap > 120
      if (keyboardOpen) {
        layer.style.setProperty('--kb', Math.round(gap) + 'px')
        sheet.style.setProperty('--sheet-h', Math.round(visualHeight - 8) + 'px')
      } else {
        layer.style.removeProperty('--kb')
        sheet.style.removeProperty('--sheet-h')
      }
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  /* Esc 关闭 + Tab 焦点留在面板内 */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
        return
      }
      if (event.key !== 'Tab') return
      const sheet = sheetRef.current
      if (!sheet) return
      const items = Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null)
      if (items.length === 0) {
        event.preventDefault()
        sheet.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !sheet.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !sheet.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [requestClose])

  /* 新消息、打字状态变化时贴到底部 */
  useEffect(() => {
    const raf = requestAnimationFrame(() => scrollToBottom(messages.length > 0 ? 'smooth' : 'auto'))
    return () => cancelAnimationFrame(raf)
  }, [messages, pending, scrollToBottom])

  /* 输入框随内容长高，最多 120px */
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, MAX_INPUT_HEIGHT) + 'px'
  }, [text])

  const submit = () => {
    const value = text.trim()
    if (!value || pending) return
    onSend(value)
    setText('')
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true })
      scrollToBottom('smooth')
    })
  }

  const onGrabPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startAt: performance.now(),
      dy: 0,
      active: true,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (sheetRef.current) sheetRef.current.style.transition = 'none'
  }

  const onGrabPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag?.active || drag.pointerId !== event.pointerId) return
    const dy = Math.max(0, event.clientY - drag.startY)
    drag.dy = dy
    if (sheetRef.current) sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`
    if (backdropRef.current) backdropRef.current.style.opacity = String(Math.max(0.15, 1 - dy / 520))
  }

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag?.active || drag.pointerId !== event.pointerId) return
    drag.active = false
    const elapsed = Math.max(1, performance.now() - drag.startAt)
    const velocity = drag.dy / elapsed
    if (drag.dy > 96 || velocity > 0.6) {
      dragRef.current = null
      requestClose()
      return
    }
    dragRef.current = null
    if (sheetRef.current) {
      sheetRef.current.style.transition = 'transform 0.26s cubic-bezier(0.22, 0.75, 0.2, 1)'
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)'
    }
    if (backdropRef.current) backdropRef.current.style.opacity = ''
  }

  return createPortal(
    <div className={'sheet-layer' + (closing ? ' is-closing' : '')} ref={layerRef}>
      <div
        className={'sheet-backdrop' + (closing ? ' is-closing' : '')}
        ref={backdropRef}
        onClick={requestClose}
        aria-hidden="true"
      />
      <div className="sheet-dock">
        <section
          className={'sheet' + (closing ? ' is-closing' : '')}
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label="自定义建模对话"
          tabIndex={-1}
        >
          <div
            className="sheet__grab"
            aria-hidden="true"
            onPointerDown={onGrabPointerDown}
            onPointerMove={onGrabPointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
          />

          <header className="sheet__head">
            <button type="button" className="sheet__close" onClick={requestClose} aria-label="关闭对话">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
            <span className="sheet__title">新对话</span>
            <span className="sheet__spacer" aria-hidden="true" />
          </header>

          <div className="chat-log" ref={logRef} role="log" aria-live="polite" aria-relevant="additions">
            {messages.map((message) => (
              <div key={message.id} className={'chat-msg chat-msg--' + message.role}>
                <p className="chat-msg__text">{message.text}</p>
              </div>
            ))}
            {pending ? (
              <div className="chat-typing" role="status">
                <i />
                <i />
                <i />
                <span className="sr-only">AI 正在输入</span>
              </div>
            ) : null}
          </div>

          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <div className="composer__field">
              <textarea
                ref={inputRef}
                className="composer__input"
                value={text}
                rows={1}
                placeholder="输入你的积木品牌和想拼的成品"
                aria-label="输入你的积木品牌和想拼的成品"
                enterKeyHint="send"
                autoComplete="off"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey) return
                  if (event.nativeEvent.isComposing) return
                  event.preventDefault()
                  submit()
                }}
              />
              <button type="submit" className="composer__send" disabled={!text.trim() || pending} aria-label="发送">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 19V5M6 11l6-6 6 6" />
                </svg>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>,
    document.body,
  )
}
