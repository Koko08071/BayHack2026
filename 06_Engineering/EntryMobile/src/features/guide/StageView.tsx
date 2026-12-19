import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { BuildDef } from '../../domain/types'
import { PartGlyph } from '../../app/ui'
import { postDone, postStep } from '../../services/stage'
import { GlbStage } from './GlbStage'
import './stage3d.css'

/**
 * 台面画面。三种渲染，按「离实时建模的距离」从近到远排：
 *   1) glb —— 有可用的 3D 模型时直接显示，可转、可全屏，按已装步数隐藏零件
 *   2) iframe —— 上游 display.html（本地副本，或识别面板里填的远程地址）
 *   3) 图示卡 —— 还没有 3D 的作品
 */
export interface StageViewProps {
  build: BuildDef
  /** 用户自己确认过的步数 */
  confirmed: number
  total: number
  /** 识别推进到的已完成步数（可选，与 confirmed 取大者） */
  liveStep?: number
  /** 显式指定的上游渲染页；空串 = 用本地 display.html */
  stageUrl?: string
  /** 可用的本地 glb；传了就优先渲染它 */
  glbSrc?: string
  /** glb 每步的零件 id，与 build.steps 一一对应 */
  glbSteps?: string[][]
}

export function StageView({
  build,
  confirmed,
  total,
  liveStep = 0,
  stageUrl = '',
  glbSrc,
  glbSteps,
}: StageViewProps) {
  const step = Math.max(confirmed, liveStep)

  if (glbSrc) {
    return (
      <StageShell className="stage-live">
        <GlbStage src={glbSrc} step={step} steps={glbSteps} />
        <span className="stage-live__badge">
          实时建模 · {Math.min(step, total)}/{total}
        </span>
      </StageShell>
    )
  }

  if (build.stageModel) {
    return <ThreeStage src={stageUrl || './display.html'} confirmed={step} total={total} />
  }

  return <CardStage build={build} confirmed={step} total={total} />
}

/* ---------------- 可全屏的舞台外壳 ---------------- */

function StageShell({ children, className }: { children: ReactNode; className: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [full, setFull] = useState(false)

  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggle = useCallback(() => {
    const el = boxRef.current
    if (!el) return
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined)
    } else {
      void el.requestFullscreen?.().catch(() => undefined)
    }
  }, [])

  return (
    <div className={`stage-shell ${className}${full ? ' is-full' : ''}`} ref={boxRef}>
      {children}
      <button
        type="button"
        className="stage-shell__full"
        onClick={toggle}
        aria-label={full ? '退出全屏' : '全屏看模型'}
      >
        {full ? '×' : '⤢'}
      </button>
    </div>
  )
}

/* ---------------- 3D ---------------- */

function ThreeStage({ src, confirmed, total }: { src: string; confirmed: number; total: number }) {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const syncedRef = useRef(0)
  const [ready, setReady] = useState(false)
  /** 本地 display.html 同源，可以点 DOM；远程页读不到，只能 postMessage */
  const remote = src !== './display.html'

  const findButton = useCallback((label: string): HTMLButtonElement | null => {
    try {
      const doc = frameRef.current?.contentDocument
      if (!doc) return null
      const list = Array.from(doc.querySelectorAll('button')) as HTMLButtonElement[]
      return list.find((b) => (b.textContent || '').includes(label)) ?? null
    } catch {
      return null
    }
  }, [])

  const enterQuiet = useCallback(() => {
    let tries = 0
    const tick = () => {
      try {
        const doc = frameRef.current?.contentDocument
        const main = doc?.querySelector('main')
        if (main?.classList.contains('project')) {
          setReady(true)
          return
        }
        const btn = findButton('净屏')
        if (btn) {
          btn.click()
          setReady(true)
          return
        }
      } catch {
        /* 跨域时忽略 */
      }
      if (++tries < 40) window.setTimeout(tick, 250)
    }
    tick()
  }, [findButton])

  /* 远程页：onLoad 后直接显示，步数用 postMessage 推过去 */
  const onLoad = useCallback(() => {
    try {
      const doc = frameRef.current?.contentDocument
      if (!doc || !doc.body) {
        setReady(true)
        return
      }
    } catch {
      setReady(true)
      return
    }
    enterQuiet()
  }, [enterQuiet])

  /* 步骤同步（本地页）：只前进，点一次「下一步」走一格 */
  useEffect(() => {
    if (!ready || remote) return
    const timer = window.setInterval(() => {
      const desired = Math.min(confirmed, Math.max(0, total - 1))
      if (syncedRef.current >= desired) return
      const btn = findButton('下一步')
      if (btn) {
        btn.click()
        syncedRef.current += 1
      }
    }, 320)
    return () => window.clearInterval(timer)
  }, [confirmed, findButton, ready, remote, total])

  /* 全部确认后点「完成」（本地页），让 3D 走到成品 */
  useEffect(() => {
    if (!ready || remote || confirmed < total) return
    const timer = window.setInterval(() => {
      const btn = findButton('完成')
      if (btn) {
        btn.click()
        window.clearInterval(timer)
      }
    }, 400)
    const stop = window.setTimeout(() => window.clearInterval(timer), 6000)
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(stop)
    }
  }, [confirmed, findButton, ready, remote, total])

  /* 远程页：完全靠 postMessage，对方按 matter:step 自己推进 */
  useEffect(() => {
    if (!remote || !ready) return
    if (confirmed >= total) postDone(frameRef.current)
    postStep(frameRef.current, confirmed, total)
  }, [confirmed, ready, remote, total])

  return (
    <div className="st3">
      <iframe
        ref={frameRef}
        className="st3__view"
        src={src}
        title="三维拼搭引导"
        allow="autoplay"
        onLoad={onLoad}
      />
      {!ready ? (
        <div className="st3__loading">
          <span className="st3__spin" />
          <span>台面正在就位</span>
        </div>
      ) : null}
    </div>
  )
}

/* ---------------- 图示卡 ---------------- */

function CardStage({ build, confirmed, total }: { build: BuildDef; confirmed: number; total: number }) {
  const done = confirmed >= total
  const step = done ? build.steps[total - 1] : build.steps[confirmed]
  const parts = build.parts.filter((p) => step?.parts.includes(p.id))
  const index = done ? total : confirmed + 1

  return (
    <div className="stc">
      <div className="stc__inner">
        <div className="stc__num" aria-hidden="true">
          {String(index).padStart(2, '0')}
        </div>
        <p className="stc__kicker">{done ? '全部完成' : `第 ${index} / ${total} 步`}</p>
        <h2 className="stc__title">{step?.title}</h2>

        <div className="stc__parts">
          {parts.map((part) => (
            <div key={part.id} className="stc__part">
              <PartGlyph kind={part.kind} color={part.color} size={46} />
              <span>{part.name}</span>
              {part.qty > 1 ? <em>×{part.qty}</em> : null}
            </div>
          ))}
        </div>

        <p className="stc__action">{step?.action}</p>
        <p className="stc__check">核对：{step?.check}</p>
      </div>
      <div className="stc__grid" aria-hidden="true" />
    </div>
  )
}