/** 共享 UI 元组件：保持与现有黑底宋体页一致的语言，但样式独立（app.css） */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { PartKind } from '../domain/types'

export function Screen({
  children,
  className = '',
  pad = true,
}: {
  children: ReactNode
  className?: string
  pad?: boolean
}) {
  return <div className={`ap-screen ${pad ? 'ap-screen--pad' : ''} ${className}`}>{children}</div>
}

export function PageHead({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  right?: ReactNode
}) {
  return (
    <header className={'ap-head' + (onBack ? '' : ' ap-head--bare')}>
      {onBack ? (
        <button type="button" className="ap-back" onClick={onBack} aria-label="返回">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </svg>
        </button>
      ) : null}
      <div className="ap-head__text">
        <h1 className="ap-head__title">{title}</h1>
        {subtitle ? <p className="ap-head__sub">{subtitle}</p> : null}
      </div>
      <div className="ap-head__right">{right}</div>
    </header>
  )
}

export function Btn({
  children,
  onClick,
  kind = 'primary',
  disabled,
  size = 'md',
  type = 'button',
  full,
}: {
  children: ReactNode
  onClick?: () => void
  kind?: 'primary' | 'ghost' | 'quiet' | 'danger'
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  type?: 'button' | 'submit'
  full?: boolean
}) {
  return (
    <button
      type={type}
      className={`ap-btn ap-btn--${kind} ap-btn--${size}${full ? ' ap-btn--full' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export function Chip({
  children,
  tone = 'plain',
}: {
  children: ReactNode
  tone?: 'plain' | 'warm' | 'green' | 'red' | 'blue'
}) {
  return <span className={`ap-chip ap-chip--${tone}`}>{children}</span>
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="ap-empty">
      <p className="ap-empty__title">{title}</p>
      {hint ? <p className="ap-empty__hint">{hint}</p> : null}
    </div>
  )
}

/** 零件小图：不依赖图片资源，按类别画矢量轮廓 */
export function PartGlyph({
  kind,
  color,
  size = 34,
}: {
  kind: PartKind
  color?: string
  size?: number
}) {
  const fill = color ?? 'rgba(244,244,246,0.66)'
  const stroke = 'rgba(255,255,255,0.22)'
  const common = { fill, stroke, strokeWidth: 1.2 } as const
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="ap-glyph">
      {kind === 'shell' && (
        <path
          d="M12 8h16a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6V14a6 6 0 0 1 6-6Z"
          {...common}
        />
      )}
      {kind === 'axle' && <rect x="9" y="17" width="22" height="6" rx="3" {...common} />}
      {kind === 'base' && <ellipse cx="20" cy="22" rx="11" ry="8" {...common} />}
      {kind === 'module' && (
        <>
          <circle cx="20" cy="20" r="10" {...common} />
          <circle cx="20" cy="20" r="3.4" fill="rgba(0,0,0,0.35)" />
        </>
      )}
      {kind === 'brick' && (
        <>
          <rect x="8" y="14" width="24" height="16" rx="3" {...common} />
          <circle cx="14.5" cy="14" r="2.4" fill={fill} stroke={stroke} strokeWidth={1.2} />
          <circle cx="25.5" cy="14" r="2.4" fill={fill} stroke={stroke} strokeWidth={1.2} />
        </>
      )}
      {kind === 'wheel' && (
        <>
          <circle cx="20" cy="20" r="10" {...common} />
          <circle cx="20" cy="20" r="4" fill="rgba(0,0,0,0.4)" />
        </>
      )}
      {kind === 'wing' && <path d="M6 26 20 10l14 16Z" {...common} />}
      {kind === 'other' && <rect x="11" y="11" width="18" height="18" rx="5" {...common} />}
    </svg>
  )
}

/** 底部抽屉：浅色遮罩 + 圆角面板，点遮罩或按 Esc 关闭 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="ap-sheet-layer" role="dialog" aria-modal="true" aria-label={title ?? '面板'}>
      <div className="ap-sheet-backdrop" onClick={onClose} />
      <div className="ap-sheet">
        <div className="ap-sheet__grab" aria-hidden="true" />
        {title ? <div className="ap-sheet__title">{title}</div> : null}
        <div className="ap-sheet__body">{children}</div>
        {footer ? <div className="ap-sheet__footer">{footer}</div> : null}
      </div>
    </div>
  )
}

/** 轻提示 */
export function useToast(): { toast: string; show: (text: string) => void } {
  const [toast, setToast] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const show = (text: string) => {
    setToast(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 2400)
  }
  return { toast, show }
}

export function Toast({ text }: { text: string }) {
  if (!text) return null
  return (
    <div className="ap-toast" role="status">
      {text}
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="ap-spinner" role="status" aria-label={label ?? '加载中'}>
      <i />
      {label ? <span>{label}</span> : null}
    </span>
  )
}

/** 进度环 */
export function Ring({ pct, size = 54 }: { pct: number; size?: number }) {
  const style = { '--p': String(Math.max(0, Math.min(100, pct))) } as CSSProperties
  return (
    <span className="ap-ring" style={{ ...style, width: size, height: size }} aria-hidden="true">
      <span className="ap-ring__hole" />
    </span>
  )
}

/** 图片选择：拍照 / 从相册选（移动端优先调用相机） */
export function PhotoButton({
  onPick,
  children,
  capture = true,
}: {
  onPick: (file: File) => void
  children: ReactNode
  capture?: boolean
}) {
  return (
    <label className="ap-btn ap-btn--ghost ap-btn--md ap-photo-btn">
      {children}
      <input
        type="file"
        accept="image/*"
        capture={capture ? 'environment' : undefined}
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onPick(file)
          event.target.value = ''
        }}
      />
    </label>
  )
}
