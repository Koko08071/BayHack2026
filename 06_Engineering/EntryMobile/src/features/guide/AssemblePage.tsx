import { useCallback, useEffect, useRef, useState } from 'react'
import { Btn, Chip, Empty, PageHead, PartGlyph, Screen, Toast, useToast } from '../../app/ui'
import { AskDock } from '../../app/AskDock'
import { goBack, goHome, navigate } from '../../app/nav'
import { getBuild } from '../../data/builds'
import { findProject } from '../../projects'
import { aiVideoGenerate } from '../../ai'
import { DEFAULT_SCENE } from '../../domain/scene'
import {
  advance,
  createSession,
  currentStep,
  progress,
  retreat,
  type Evidence,
  type SessionState,
} from '../../domain/session'
import type { Zone } from '../../domain/types'
import { lightZone, ZONE_LABEL } from '../../services/station'
import { listRecords } from '../../services/store'
import { saveTask, uid, now } from '../../services/store'
import type { TearRecord, Work } from '../../domain/types'
import { saveWork } from '../../services/store'
import { StationMap } from './StationMap'
import { VisionPanel } from './VisionPanel'
import {
  completedSteps,
  DEFAULT_VISION_ENABLED_KEY,
  DEFAULT_VISION_MODEL,
  readVisionEndpoint,
  useVision,
  writeVisionEndpoint,
  type VisionSnapshot,
} from '../../services/vision'
import { readStageUrl, writeStageUrl } from '../../services/stage'
import './assemble.css'

type Phase = 'evidence' | 'guide' | 'done'

function readEvidence(buildId: string): Evidence {
  try {
    const raw = sessionStorage.getItem('matter.evidence.' + buildId)
    if (raw === 'official' || raw === 'recorded' || raw === 'found') return raw
  } catch {
    /* ignore */
  }
  return 'official'
}

export function AssemblePage({ buildId }: { buildId: string }) {
  const build = getBuild(buildId)
  const project = findProject(buildId)
  const total = build?.steps.length ?? 0

  const [phase, setPhase] = useState<Phase>('evidence')
  const [evidence, setEvidence] = useState<Evidence>(() => readEvidence(buildId))
  const [session, setSession] = useState<SessionState>(() => createSession(buildId, readEvidence(buildId)))
  const [records, setRecords] = useState<TearRecord[]>([])
  const [linkedRecord, setLinkedRecord] = useState<TearRecord | null>(null)
  const { toast, show } = useToast()
  const [video, setVideo] = useState<{
    open: boolean
    status: 'working' | 'ready' | 'error'
    progress: number
    url: string
    note: string
  }>({ open: false, status: 'working', progress: 0, url: '', note: '' })
  const [visionOn, setVisionOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEFAULT_VISION_ENABLED_KEY) === '1'
    } catch {
      return false
    }
  })
  const [visionEndpoint, setVisionEndpoint] = useState(() => readVisionEndpoint())
  const [stageUrl, setStageUrl] = useState(() => readStageUrl())
  const [panelOpen, setPanelOpen] = useState(false)

  const step = currentStep(build, session)
  const stat = progress(session, build)

  useEffect(() => {
    let alive = true
    void listRecords().then((list) => {
      if (!alive) return
      setRecords(list.filter((r) => r.buildId === buildId))
    })
    return () => {
      alive = false
    }
  }, [buildId])

  /* 台面灯光跟随当前步骤 */
  useEffect(() => {
    if (phase !== 'guide') return
    void lightZone(step?.zone ?? null)
  }, [phase, step?.zone])

  /* 离开页面时灭灯 */
  useEffect(() => () => void lightZone(null), [])

  /* 识别推进到全部完成时，同样进入完成页（只前进，不会因为识别抖动回退） */
  useEffect(() => {
    if (phase !== 'guide' || total === 0) return
    if (session.done >= total) {
      setPhase('done')
      void lightZone(null)
    }
  }, [phase, session.done, total])

  const title = project?.name ?? '这个作品'

  /* 识别快照：只补齐到「已完成步数」，不回退；识别不可用完全不影响手动流程 */
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  }, [session])

  const handleSnapshot = useCallback(
    (snap: VisionSnapshot) => {
      if (!build) return
      const prev = sessionRef.current
      const groups = build.steps.map((item) => item.parts)
      let target = 0
      if (snap.status === 'completed') {
        target = total
      } else if (snap.protocol === 2) {
        // v2 的 step 是当前步（1 起）：先用已装零件反推，反推不出来再保守减一
        target = completedSteps(snap.installed, groups)
        if (target === 0 && snap.currentStep > 1) target = snap.currentStep - 1
      } else {
        target = snap.step
      }
      target = Math.max(0, Math.min(total, target))
      if (target <= prev.done) return
      let next = prev
      while (next.done < target) next = advance(build, next)
      sessionRef.current = next
      setSession(next)
    },
    [build, total],
  )

  const vision = useVision({
    endpoint: visionEndpoint,
    enabled: visionOn && phase === 'guide',
    total,
    modelId: DEFAULT_VISION_MODEL,
    onSnapshot: handleSnapshot,
  })

  const startGuide = useCallback(() => {
    setPhase('guide')
    setSession((prev) => ({ ...prev, startedAt: now(), updatedAt: now() }))
  }, [])

  const confirmStep = useCallback(() => {
    if (!build) return
    const next = advance(build, session)
    setSession(next)
    if (next.done >= build.steps.length) {
      setPhase('done')
      void lightZone(null)
    }
  }, [build, session])

  const goBackStep = useCallback(() => {
    if (!build) return
    setSession((prev) => retreat(prev))
  }, [build])

  const completeAll = useCallback(() => {
    if (!build) return
    let next = sessionRef.current
    while (next.done < total) next = advance(build, next)
    sessionRef.current = next
    setSession(next)
  }, [build, total])

  const createWorkAndScene = useCallback(() => {
    const work: Work = {
      id: uid('work'),
      title: `${title} · 夜里的场景`,
      buildId,
      createdAt: now(),
      updatedAt: now(),
      materials: build?.parts.map((p) => p.name) ?? [],
      intent: '从刚拼好的实物出发，给它做一段场景',
      scene: { ...DEFAULT_SCENE },
    }
    void saveWork(work).then(() => navigate(`#/scene/${work.id}`))
  }, [build, buildId, title])

  const keepRecord = useCallback(() => {
    void saveTask({
      id: uid('task'),
      buildId,
      evidence,
      startedAt: session.startedAt,
      updatedAt: now(),
      done: session.done,
      partsReady: true,
      status: 'active',
    }).then(() => {
      show('已保留这次拼搭，回到「我的」能看到')
      window.setTimeout(() => goHome('mine'), 900)
    })
  }, [buildId, evidence, session.done, session.startedAt, show])

  const command = useCallback(
    (text: string): { reply?: string; action?: string } | null => {
      const t = text.replace(/\s/g, '')
      if (/(下一步|继续|装好了)/.test(t)) {
        if (!step) return { reply: '全部步骤都确认过了，你可以对照成品图再检查一遍。' }
        const nextStep = build?.steps[session.done + 1]
        confirmStep()
        return {
          reply: nextStep
            ? `这一步先按核对项看一遍，确认后进入下一步：${nextStep.title}。`
            : '这是最后一步了。确认装好，我们再对照成品图。',
          action: 'next',
        }
      }
      if (/(再看|重看)/.test(t)) {
        return {
          reply: step
            ? `再看一遍第 ${step.n} 步「${step.title}」：${step.from}。${step.action}。核对一下——${step.check}。`
            : '这一步已经全部确认过了。',
        }
      }
      return null
    },
    [build, confirmStep, session.done, step],
  )

  if (!build) {
    return (
      <Screen>
        <PageHead title="还没接入这个作品" onBack={() => goBack('#/')} />
        <Empty title="这件作品还没有装配说明" hint="回图纸里换一个，或者去「创作」用自己的材料做一个。" />
        <div className="ap-actions">
          <Btn onClick={() => goHome('drawings')}>回图纸</Btn>
        </div>
      </Screen>
    )
  }

  const visionLine = (() => {
    if (!visionOn) return '识别未开启 · 点「识别设置」接上摄像头'
    if (vision.status === 'connecting') return '识别连接中…'
    if (vision.status === 'error') return '识别离线 · 照常点按钮推进，连上后自动同步'
    const snap = vision.snapshot
    if (!snap) return '识别已连接 · 等第一帧'
    if (snap.protocol === 2) {
      const label =
        snap.status === 'correct'
          ? '这一步已确认'
          : snap.status === 'incorrect'
            ? '放错了，本步先别继续'
            : snap.status === 'ready'
              ? '可以装了'
              : snap.status === 'waiting'
                ? '等放件'
                : snap.status === 'completed'
                  ? '全部完成'
                  : snap.status || ''
      const extra = snap.error?.message || snap.hint
      return `识别在第 ${snap.currentStep}/${total} 步 · ${label}${extra ? ` · ${extra}` : ''}`
    }
    return `已识别 ${snap.step}/${total} 步 · 置信度 ${Math.round(snap.confidence * 100)}%`
  })()

  return (
    <Screen className="as">
      <PageHead
        title={title}
        onBack={() => navigate(`#/p/${buildId}`)}
        right={
          phase === 'guide' ? (
            <span className="as__progress">
              {stat.done}/{stat.total}
            </span>
          ) : undefined
        }
      />

      {phase === 'evidence' ? (
        <div className="ap-stack ap-gap-8 as__body">
          <EvidenceRow
            active={evidence === 'official'}
            title="用官方说明书"
            desc="套件自带的 4 步说明，零件与步骤都已核对"
            badge="推荐"
            onClick={() => setEvidence('official')}
          />
          <EvidenceRow
            active={evidence === 'recorded'}
            title="我有拆解记录"
            desc={
              records.length
                ? `找到 ${records.length} 条这个作品的记录，可以从拆前状态接着装`
                : '还没有这个作品的拆解记录'
            }
            disabled={records.length === 0}
            onClick={() => setEvidence('recorded')}
          />

          {evidence === 'recorded' && records.length ? (
            <div className="ap-list">
              {records.map((record) => (
                <button
                  key={record.id}
                  type="button"
                  className={'ap-row' + (linkedRecord?.id === record.id ? ' is-picked' : '')}
                  onClick={() => setLinkedRecord(record)}
                >
                  <div className="ap-row__main">
                    <p className="ap-row__title">{record.title}</p>
                    <p className="ap-row__sub">
                      拆了 {record.parts.length} 件 · 待确认 {record.parts.filter((p) => p.uncertain).length} 件
                    </p>
                  </div>
                  <span className="ap-row__side">{linkedRecord?.id === record.id ? '已选' : '选它'}</span>
                </button>
              ))}
            </div>
          ) : null}

          {evidence === 'recorded' && linkedRecord ? (
            <div className="as__note">
              <p>会用「{linkedRecord.title}」的拆前状态作对照。</p>
              <p className="ap-small ap-muted">
                装的时候会先看记录里的原位和朝向。记录里有{' '}
                {linkedRecord.parts.filter((p) => p.uncertain).length} 处说不清，到时候会单独标出来。
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {phase === 'evidence' ? (
        <div className="ap-actions">
          <Btn
            onClick={() => {
              try {
                sessionStorage.setItem('matter.evidence.' + buildId, evidence)
              } catch {
                /* ignore */
              }
              startGuide()
            }}
          >
            开始拼搭
          </Btn>
        </div>
      ) : null}

      {phase === 'guide' || phase === 'done' ? (
        <>
          <div className="ap-stack ap-gap-14 as__body">
            <div className="as__blank" aria-hidden="true" />

            <div className={'as__vision is-' + vision.status}>
              <span className="as__vision-dot" aria-hidden="true" />
              <span className="as__vision-text">{visionLine}</span>
              <button type="button" className="as__vision-btn" onClick={() => setPanelOpen(true)}>
                识别设置
              </button>
            </div>

            {phase === 'guide' && step ? (
              <>
                <div className="as__stepbar">
                  <span className="as__stepnum">{String(step.n).padStart(2, '0')}</span>
                  <div className="as__stepmain">
                    <p className="as__steptitle">{step.title}</p>
                    <p className="as__stepfrom">
                      {step.zone === 'center'
                        ? step.from
                        : `去 ${ZONE_LABEL[step.zone]}，${step.from.replace(/^[A-D] 盘，?/, '')}`}
                    </p>
                  </div>
                  <Chip tone="warm">灯在 {step.zone}</Chip>
                </div>

                <div className="as__map">
                  <StationMap active={step.zone} pieceCount={countByZone(build)} />
                </div>

                <button
                  type="button"
                  className="as__video-btn"
                  onClick={() => {
                    if (video.url) {
                      setVideo((v) => ({ ...v, open: true }))
                      return
                    }
                    setVideo({ open: true, status: 'working', progress: 0, url: '', note: '正在提交任务…' })
                    void aiVideoGenerate(
                      `三维渲染，塑料积木拼搭过程特写：${step.title}。${step.action}。桌面上四片浅色零件盘，柔和均匀的灯光，深色背景，镜头稳定，不要文字。`,
                      {
                        ratio: '16:9',
                        duration: 5,
                        intervalMs: 4000,
                        onProgress: (p) => {
                          setVideo((v) => {
                            if (!v.open) return v
                            const pct = Math.max(0, Math.min(100, Math.round(p.progress ?? 0)))
                            return {
                              ...v,
                              progress: pct,
                              note:
                                p.status === 'running'
                                  ? `正在出片 ${pct}%`
                                  : p.status === 'succeeded'
                                    ? '收尾中…'
                                    : '排队中…',
                            }
                          })
                        },
                      },
                    )
                      .then((blob) => {
                        setVideo({ open: true, status: 'ready', progress: 100, url: URL.createObjectURL(blob), note: '' })
                      })
                      .catch((e: unknown) => {
                        setVideo({ open: true, status: 'error', progress: 0, url: '', note: '这条没生成出来：' + String(e).slice(0, 80) })
                      })
                  }}
                >
                  <span className="as__video-dot" />
                  看这一步怎么装
                </button>

                <div className="as__check">
                  <p className="as__check-label">动手之前先看一眼</p>
                  <p className="as__check-text">{step.check}</p>
                </div>

                <div className="as__guide-actions">
                  <Btn kind="ghost" size="md" onClick={goBackStep} disabled={session.done === 0}>
                    上一步
                  </Btn>
                  <Btn onClick={confirmStep}>装好了，下一步</Btn>
                </div>

                <AskDock
                  title={`问小搭 · 第 ${step.n} 步 ${step.title}`}
 context={`你在陪用户拼 FOXPOP 手柄。共 4 步，现在第 ${step.n} 步「${step.title}」，已确认 ${session.done} 步。
这一步去 ${ZONE_LABEL[step.zone]} 拿：${step.from}。在中央：${step.action}。下一步前要核对：${step.check}。
台面是四片浅盘 A/B/C/D + 中央哑光垫，灯现在亮在 ${step.zone} 盘。回答一到两句，只围绕这一步，不要替用户判断是否装完；看不清就请他移开手。`}
                  quick={['我现在能合盖了吗？', '这一步装在哪？', '再看一遍']}
                  onCommand={command}
                  offset={20}
                />
              </>
            ) : null}

            {phase === 'done' ? (
              <div className="as__done">
                <p className="as__done-kicker">四步都确认过了</p>
                <h2 className="as__done-title">手柄拼好了</h2>
                <p className="as__done-text">
                  对照一下圆盘和彩键的位置。有一只不对，可以回到相关步骤改；都对，就算完成。
                </p>
                <div className="as__done-list">
                  {build.parts.map((part) => (
                    <span key={part.id} className="as__done-part">
                      <PartGlyph kind={part.kind} color={part.color} size={18} />
                      {part.name}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {phase === 'done' ? (
            <div className="ap-actions as__done-actions">
              <Btn kind="ghost" onClick={() => { show('这次操作已结束'); goHome('drawings') }}>
                完成
              </Btn>
              <Btn kind="ghost" onClick={keepRecord}>保留记录</Btn>
              <Btn onClick={createWorkAndScene}>用它去创造</Btn>
            </div>
          ) : null}
        </>
      ) : null}

      {video.open ? (
        <div className="as__video-layer" role="dialog" aria-modal="true" aria-label="这一步的动态演示">
          <button
            type="button"
            className="as__video-x"
            aria-label="关闭"
            onClick={() => setVideo((v) => ({ ...v, open: false }))}
          >
            ×
          </button>
          {video.status === 'ready' ? (
            <video className="as__video-player" src={video.url} controls autoPlay playsInline />
          ) : (
            <div className={`as__video-wait${video.status === 'error' ? ' as__video-wait--error' : ''}`}>
              <p className="as__video-wait-title">{video.status === 'error' ? '没出来' : '正在生成这一步的演示'}</p>
              <p className="as__video-wait-note">{video.note}</p>
              {video.status !== 'error' ? (
                <div className="as__video-bar">
                  <i style={{ width: video.progress + '%' }} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <VisionPanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        state={vision}
        endpoint={visionEndpoint}
        enabled={visionOn}
        total={total}
        onChange={(endpoint, enabled) => {
          const next = endpoint.trim()
          writeVisionEndpoint(next)
          setVisionEndpoint(next)
          setVisionOn(enabled)
          try {
            localStorage.setItem(DEFAULT_VISION_ENABLED_KEY, enabled ? '1' : '0')
          } catch {
            /* ignore */
          }
        }}
        stageUrl={stageUrl}
        onStageChange={(url) => {
          writeStageUrl(url)
          setStageUrl(url)
        }}
        onDebugAdvance={phase === 'guide' ? confirmStep : undefined}
        onDebugComplete={phase === 'guide' ? completeAll : undefined}
      />

      <Toast text={toast} />
    </Screen>
  )
}

function EvidenceRow({
  active,
  title,
  desc,
  badge,
  disabled,
  onClick,
}: {
  active: boolean
  title: string
  desc: string
  badge?: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={'as__ev' + (active ? ' is-on' : '') + (disabled ? ' is-off' : '')}
      onClick={disabled ? undefined : onClick}
      aria-pressed={active}
      disabled={disabled}
    >
      <span className="as__ev-radio" aria-hidden="true" />
      <span className="as__ev-main">
        <span className="as__ev-title">
          {title}
          {badge ? <Chip tone="green">{badge}</Chip> : null}
        </span>
        <span className="as__ev-desc">{desc}</span>
      </span>
    </button>
  )
}

function countByZone(build: ReturnType<typeof getBuild>): Partial<Record<Zone, number>> {
  const out: Partial<Record<Zone, number>> = {}
  for (const part of build?.parts ?? []) {
    const zone = part.zone?.startsWith('A')
      ? 'A'
      : part.zone?.startsWith('B')
        ? 'B'
        : part.zone?.startsWith('C')
          ? 'C'
          : part.zone?.startsWith('D')
            ? 'D'
            : null
    if (zone) out[zone] = (out[zone] ?? 0) + part.qty
  }
  return out
}
