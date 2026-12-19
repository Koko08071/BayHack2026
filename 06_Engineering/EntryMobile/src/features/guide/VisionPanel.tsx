import { useEffect, useState } from 'react'
import type { VisionState } from '../../services/vision'
import './visionpanel.css'

export interface VisionPanelProps {
  open: boolean
  onClose: () => void
  state: VisionState
  endpoint: string
  enabled: boolean
  total: number
  onChange: (endpoint: string, enabled: boolean) => void
  /** 队友的 3D 渲染服务地址；空字符串表示改用本地 glb */
  stageUrl: string
  onStageChange: (url: string) => void
  /** 用系统浏览器打开渲染地址（可选回调，仅用于埋点/关闭面板） */
  onOpenStage?: () => void
  /** 调试用：手动推进一步 */
  onDebugAdvance?: () => void
  /** 调试用：直接进入完成流程 */
  onDebugComplete?: () => void
}

const STATUS_TEXT: Record<VisionState['status'], string> = {
  off: '未连接',
  connecting: '正在连接',
  online: '已连接',
  error: '连不上',
}

/**
 * 设置面板：平时完全不出现（拼搭页只显示模型），
 * 只有点右上角那个小点才打开。改渲染地址、可选地接识别服务都在这里。
 */
export function VisionPanel({
  open,
  onClose,
  state,
  endpoint,
  enabled,
  total,
  onChange,
  stageUrl,
  onStageChange,
  onOpenStage,
  onDebugAdvance,
  onDebugComplete,
}: VisionPanelProps) {
  const [draft, setDraft] = useState(endpoint)
  const [draftStage, setDraftStage] = useState(stageUrl)

  useEffect(() => {
    if (open) {
      setDraft(endpoint)
      setDraftStage(stageUrl)
    }
  }, [open, endpoint, stageUrl])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const dot = state.status === 'online' ? 'on' : state.status === 'error' ? 'err' : 'off'

  return (
    <div className="vp-layer" role="dialog" aria-modal="true" aria-label="设置">
      <div className="vp-backdrop" onClick={onClose} />
      <section className="vp-sheet">
        <div className="vp-sheet__grab" aria-hidden="true" />
        <header className="vp-sheet__head">
          <span className="vp-sheet__title">设置</span>
          <button type="button" className="vp-sheet__close" onClick={onClose} aria-label="收起">
            ×
          </button>
        </header>

        <div className="vp-sheet__body">
          <div className="vp-block" style={{ borderTop: 0, paddingTop: 0 }}>
            <p className="vp-block__title">模型渲染</p>
            <label className="vp-field">
              <span className="vp-label">队友的渲染服务地址</span>
              <input
                className="vp-input"
                value={draftStage}
                onChange={(event) => setDraftStage(event.target.value)}
                placeholder="http://192.168.x.x:8000/display?clean=1&relay=1"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="vp-actions">
              <button
                type="button"
                className="vp-btn vp-btn--primary"
                onClick={() => {
                  onStageChange(draftStage.trim())
                  onClose()
                }}
              >
                应用
              </button>
              <button
                type="button"
                className="vp-btn"
                onClick={() => {
                  onStageChange('')
                  onClose()
                }}
              >
                改用本地渲染
              </button>
            </div>
            <div className="vp-actions">
              <a className="vp-btn" href={stageUrl || undefined} target="_blank" rel="noreferrer" onClick={onOpenStage}>
                用浏览器打开这个地址
              </a>
            </div>
            <p className="vp-detail">
              留空用 entry 自带的台面渲染；填入后整个台面区域就是对方的页面。
              如果浏览器能打开、这里空白，多半是对方禁止被 iframe 嵌入（要加 X-Frame-Options: ALLOWALL）。
            </p>
          </div>

          <div className="vp-block">
            <p className="vp-block__title">识别（可选）</p>
            <p className="vp-detail">
              只有想用自己的识别结果驱动进度时才需要填。不填不影响渲染。
            </p>
            <p className="vp-line">
              <span className="vp-label">状态</span>
              <span className={'vp-value vp-value--' + dot}>{STATUS_TEXT[state.status]}</span>
            </p>
            <label className="vp-field">
              <span className="vp-label">识别服务地址</span>
              <input
                className="vp-input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="ws://192.0.2.10:8000/ws"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="vp-actions">
              <button
                type="button"
                className="vp-btn vp-btn--primary"
                onClick={() => onChange(draft.trim(), Boolean(draft.trim()))}
              >
                {enabled && endpoint ? '重新连接' : '连接'}
              </button>
              <button
                type="button"
                className="vp-btn"
                onClick={() => onChange('', false)}
                disabled={!enabled}
              >
                断开
              </button>
            </div>
            {state.snapshot ? (
              <div className="vp-kv">
                {state.snapshot.protocol === 2 ? (
                  <>
                    <span>step</span><b>{state.snapshot.currentStep} / {state.snapshot.totalSteps}</b>
                    <span>status</span><b>{state.snapshot.status || '—'}</b>
                    <span>session</span><b>{state.snapshot.sessionId || '—'}</b>
                    <span>revision</span><b>{state.snapshot.revision}</b>
                    <span>目标件</span><b>{state.snapshot.installed.join(', ') || '—'}</b>
                    {state.snapshot.error?.message || state.snapshot.hint ? (
                      <>
                        <span>提示</span><b>{state.snapshot.error?.message || state.snapshot.hint}</b>
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <span>step</span><b>{state.snapshot.step} / {total}</b>
                    <span>stable</span><b>{state.snapshot.stable ? '是' : '否'}</b>
                    <span>置信度</span><b>{state.snapshot.confidence.toFixed(2)}</b>
                    <span>已装</span><b>{state.snapshot.installed.join(', ') || '—'}</b>
                  </>
                )}
              </div>
            ) : null}
            {state.log.length ? (
              <pre className="vp-log">{state.log.map((row) => row.text).join('\n')}</pre>
            ) : null}
          </div>

          <div className="vp-block">
            <p className="vp-block__title">调试</p>
            <div className="vp-actions">
              <button type="button" className="vp-btn" onClick={onDebugAdvance} disabled={!onDebugAdvance}>
                手动 +1 步
              </button>
              <button type="button" className="vp-btn" onClick={onDebugComplete} disabled={!onDebugComplete}>
                直接完成
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
