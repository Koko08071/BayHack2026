/**
 * 创作方案页：先看清方案能不能跟，再一步一步搭。
 *
 * 状态机：detail（方案详情 + 试拼确认）→ guide（逐步引导）→ done（三步收尾）。
 * 试拼确认只改本页状态，不写回方案数据 —— 方案本身还是「需要补充或试拼」。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { AskDock } from '../../app/AskDock'
import { goBack, goHome, navigate } from '../../app/nav'
import { Btn, Chip, Empty, PageHead, PartGlyph, Screen } from '../../app/ui'
import { PREBUILT_PLANS } from '../../data/prebuilt'
import { advance, createSession, retreat, type SessionState } from '../../domain/session'
import type { BuildDef, CreatePlan, Work } from '../../domain/types'
import { now, saveWork, uid } from '../../services/store'
import { lightZone, ZONE_LABEL } from '../../services/station'
import { PLAN_STATUS_MEANING, PLAN_STATUS_META, readStoredPlans } from './plans'
import './create.css'

type Phase = 'detail' | 'guide' | 'done'

const QUICK_QUESTIONS = ['这一步装在哪？', '我拿到的件对吗？', '再看一遍']

function findPlan(planId: string): CreatePlan | undefined {
  return readStoredPlans().find((plan) => plan.id === planId) ?? PREBUILT_PLANS.find((plan) => plan.id === planId)
}

/** 零件没写盘位时，从步骤里找它该从哪拿 */
function zoneOfPart(plan: CreatePlan, partId: string): string {
  const step = plan.steps.find((item) => item.parts.includes(partId))
  return step ? ZONE_LABEL[step.zone] : ''
}

/** 「先试这一步」试什么：优先用方案自己写的待试项 */
function trialPrompt(plan: CreatePlan): string {
  const unknown = plan.unknowns[0]
  if (unknown) return unknown
  const step = plan.steps[0]
  if (step) return `把「${step.title}」先试装一遍：${step.check}`
  return '先试一件最关键的地方，看能不能装到位。'
}

export function CreateRunPage({ planId }: { planId: string }) {
  const plan = useMemo(() => findPlan(planId), [planId])
  const build = useMemo<BuildDef | undefined>(
    () =>
      plan
        ? {
            id: plan.id,
            summary: plan.idea,
            sourceLabel: `${PLAN_STATUS_META[plan.status].label} · ${plan.steps.length} 步`,
            evidence: 'trial',
            parts: plan.parts,
            steps: plan.steps,
          }
        : undefined,
    [plan],
  )

  const [phase, setPhase] = useState<Phase>('detail')
  const [session, setSession] = useState<SessionState>(() => createSession(planId, 'trial'))
  const [trialPassed, setTrialPassed] = useState(false)
  const [savedId, setSavedId] = useState('')
  const workRef = useRef<Work | null>(null)

  const total = plan?.steps.length ?? 0
  const done = Math.min(session.done, total)
  const step = plan?.steps[done]

  // 引导时点亮硬件对应盘位；离开或步骤变化时重新点亮
  useEffect(() => {
    if (phase !== 'guide' || !step) return
    void lightZone(step.zone)
    return () => {
      void lightZone(null)
    }
  }, [phase, step])

  if (!plan) {
    return (
      <Screen className="cr-run">
        <PageHead title="创作方案" onBack={() => goBack('#/create')} />
        <Empty
          title="这个方案找不到了"
          hint="可能是刷新之后方案没留住，或者链接不完整。回创作页重新出一份就好。"
        />
        <div className="ap-actions">
          <Btn size="lg" onClick={() => navigate('#/create')}>
            回创作页
          </Btn>
        </div>
      </Screen>
    )
  }

  const info = PLAN_STATUS_META[plan.status]
  const canStart = total > 0 && done < total && (plan.status === 'followable' || trialPassed)

  const backToDetail = () => {
    if (total > 0 && session.done >= total) setSession(createSession(planId, 'trial'))
    setPhase('detail')
  }

  const goNext = () => {
    if (!build) return
    const next = advance(build, session)
    setSession(next)
    if (next.status === 'done') setPhase('done')
  }

  const ensureWork = async (): Promise<Work | null> => {
    if (workRef.current) return workRef.current
    const at = now()
    const work: Work = {
      id: uid('work'),
      title: plan.title,
      createdAt: at,
      updatedAt: at,
      materials: plan.materials.length > 0 ? plan.materials : plan.parts.map((part) => part.name),
      intent: plan.idea,
    }
    workRef.current = work
    await saveWork(work)
    setSavedId(work.id)
    return work
  }

  const keepOnly = async () => {
    await ensureWork()
  }

  const makeScene = async () => {
    const work = await ensureWork()
    if (work) navigate(`#/scene/${work.id}`)
  }

  if (phase === 'done') {
    return (
      <Screen className="cr-run">
        <PageHead title="搭好了" subtitle={plan.title} onBack={backToDetail} />
        <div className="cr-done">
          <span className="cr-done__badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.5 12.5 9 17l10.5-10.5" />
            </svg>
          </span>
          <h2 className="cr-done__title">{plan.title}，搭完了</h2>
          <p className="cr-done__text">实物已经在手上，{total} 步都确认过了。接下来留下什么，由你定。</p>

          {savedId ? (
            <>
              <div className="cr-saved">
                <p className="cr-saved__title">已存进我的作品</p>
                <p className="cr-saved__text">材料清单和这次的想法都一起记下了，随时能在「我的」里找回来。</p>
                <div className="cr-saved__actions">
                  <Btn kind="ghost" size="md" onClick={() => goHome()}>
                    回首页
                  </Btn>
                  <Btn size="md" onClick={() => navigate(`#/w/${savedId}`)}>
                    看档案
                  </Btn>
                </div>
              </div>
              <Btn kind="quiet" size="md" onClick={() => void makeScene()}>
                再给它做一段场景
              </Btn>
            </>
          ) : (
            <div className="cr-choices">
              <button type="button" className="cr-choice" onClick={() => void keepOnly()}>
                <span className="cr-choice__title">只保留实物</span>
                <span className="cr-choice__sub">把这次搭的记进「我的作品」，不再加别的。</span>
                <span className="cr-choice__go" aria-hidden="true">
                  ›
                </span>
              </button>
              <button type="button" className="cr-choice" onClick={() => void makeScene()}>
                <span className="cr-choice__title">给它做一段场景</span>
                <span className="cr-choice__sub">存下来，再去场景共创里调灯光和氛围。</span>
                <span className="cr-choice__go" aria-hidden="true">
                  ›
                </span>
              </button>
              <button type="button" className="cr-choice" onClick={backToDetail}>
                <span className="cr-choice__title">再看看方案</span>
                <span className="cr-choice__sub">回到方案详情，比较一下别的方案也可以。</span>
                <span className="cr-choice__go" aria-hidden="true">
                  ›
                </span>
              </button>
            </div>
          )}
        </div>
      </Screen>
    )
  }

  if (phase === 'guide' && step) {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    const stepParts = plan.parts.filter((part) => step.parts.includes(part.id))
    const context = `你是「小搭」，正在陪用户跟搭一份创作方案。作品：${plan.title}。方案状态：${info.label}——${PLAN_STATUS_MEANING[plan.status]}。当前第 ${step.n} 步（共 ${total} 步）「${step.title}」：从${step.from}取件，放在${ZONE_LABEL[step.zone]}；${step.action}。做完要核对：${step.check}。只回答跟当前这一步有关的问题，用简短中文，语气克制；不确定的事就说要现场看，不要编造材料或步骤。`

    return (
      <Screen className="cr-run">
        <PageHead
          title={plan.title}
          subtitle={`跟搭中 · ${info.label}`}
          onBack={backToDetail}
          right={<span className="cr-count">{done + 1} / {total}</span>}
        />
        <div
          className="cr-progress"
          role="progressbar"
          aria-label="跟搭进度"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={step.n}
        >
          <span className="cr-progress__bar" style={{ width: `${pct}%` }} />
        </div>

        <div className="cr-guide">
          <div className="cr-guide__meta">
            <span>
              第 {done + 1} 步，共 {total} 步
            </span>
            <span>{pct}%</span>
          </div>

          <article className="cr-step">
            <div className="cr-step__top">
              <span className="cr-step__n">第 {step.n} 步</span>
              <span className="cr-step__zone">
                <i className="cr-step__dot" aria-hidden="true" />
                {ZONE_LABEL[step.zone]}
              </span>
            </div>
            <h2 className="cr-step__title">{step.title}</h2>
            <dl className="cr-rows">
              <div className="cr-row">
                <dt className="cr-row__k">去哪里拿</dt>
                <dd className="cr-row__v">{step.from}</dd>
              </div>
              <div className="cr-row">
                <dt className="cr-row__k">怎么做</dt>
                <dd className="cr-row__v">{step.action}</dd>
              </div>
              <div className="cr-row">
                <dt className="cr-row__k">核对什么</dt>
                <dd className="cr-row__v">{step.check}</dd>
              </div>
            </dl>
            {stepParts.length > 0 ? (
              <div className="cr-step__parts">
                {stepParts.map((part) => (
                  <span key={part.id} className="cr-step__part">
                    <PartGlyph kind={part.kind} color={part.color} size={24} />
                    {part.name}
                    {part.qty > 1 ? ` ×${part.qty}` : ''}
                  </span>
                ))}
              </div>
            ) : null}
          </article>

          <p className="cr-guide__note">拿不准就点右下角问小搭；这一步没装好也没关系，可以回到上一步。</p>
        </div>

        <div className="ap-actions">
          <Btn kind="ghost" size="lg" onClick={() => setSession((prev) => retreat(prev))} disabled={done === 0}>
            上一步
          </Btn>
          <Btn size="lg" onClick={goNext}>
            这一步好了
          </Btn>
        </div>

        <AskDock
          title={`问小搭 · 正在搭${plan.title}`}
          context={context}
          quick={QUICK_QUESTIONS}
        />
      </Screen>
    )
  }

  const flagText =
    plan.status === 'followable'
      ? '材料对得上，步骤也齐，可以直接开始。'
      : plan.status === 'trial'
        ? '大部分步骤能走，但有一处要先试；试过再开始。'
        : '这只是一个造型方向，能不能搭出来还要现场试。'

  const trialItem = trialPrompt(plan)
  const trialsLeft = Math.max(0, plan.unknowns.length - 1)

  return (
    <Screen className="cr-run">
      <PageHead
        title={plan.title}
        subtitle={`${info.label} · ${total} 步`}
        onBack={() => goBack('#/create')}
      />
      <div className="cr-run__body">
        <section className="ap-card cr-brief">
          <p className="cr-brief__idea">{plan.idea}</p>
          <div className="cr-brief__meta">
            <Chip tone={info.tone}>{info.label}</Chip>
            <Chip>{plan.parts.length} 件</Chip>
            <Chip>{total} 步</Chip>
          </div>
          <p className="cr-brief__meaning">{PLAN_STATUS_MEANING[plan.status]}</p>
        </section>

        <div className={`cr-flag cr-flag--${info.tone}`}>{flagText}</div>

        {plan.status !== 'followable' ? (
          <section className={`cr-trial${trialPassed ? ' cr-trial--done' : ''}`}>
            <p className="cr-trial__label">{trialPassed ? '已经试过' : '先试这一步'}</p>
            <p className="cr-trial__q">{trialItem}</p>
            <p className="cr-trial__hint">
              {trialPassed
                ? '这一处确认过了，可以按步骤往下走。后面如果发现不对，随时停下来。'
                : '先拿手边的件试一下，确认能装再继续；这一步的结果不会写进方案。'}
            </p>
            {trialPassed ? (
              <div>
                <Chip tone="green">已试过</Chip>
                {trialsLeft > 0 ? <span className="cr-trial__rest">另外还有 {trialsLeft} 项要留意</span> : null}
              </div>
            ) : (
              <div className="cr-trial__actions">
                <Btn size="md" onClick={() => setTrialPassed(true)}>
                  试过了，可以
                </Btn>
                <Btn kind="ghost" size="md" onClick={() => navigate('#/create')}>
                  换个方案
                </Btn>
              </div>
            )}
          </section>
        ) : null}

        <div className="cr-section-head">
          <h2 className="ap-section-title">材料清单</h2>
          <span className="cr-section-head__meta">从四个盘和中央取</span>
        </div>
        <div className="cr-parts">
          {plan.parts.map((part) => (
            <div key={part.id} className="cr-part">
              <PartGlyph kind={part.kind} color={part.color} size={30} />
              <div className="cr-part__text">
                <p className="cr-part__name">
                  {part.name}
                  {part.qty > 1 ? ` ×${part.qty}` : ''}
                </p>
                <p className="cr-part__sub">{part.zone || zoneOfPart(plan, part.id) || '台面上找一找'}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="cr-section-head">
          <h2 className="ap-section-title">还要试 / 还不确定</h2>
        </div>
        {plan.unknowns.length > 0 ? (
          <ul className="cr-needs">
            {plan.unknowns.map((item) => (
              <li key={item} className="cr-need">
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p className="cr-clear">没有待试项：这份方案的材料和步骤都能对上。</p>
        )}

        <div className="cr-section-head">
          <h2 className="ap-section-title">跟搭步骤</h2>
          <span className="cr-section-head__meta">{total} 步</span>
        </div>
        {total > 0 ? (
          <ol className="cr-step-list">
            {plan.steps.map((item) => (
              <li key={`${item.n}-${item.title}`} className="cr-step-list__item">
                <span className="cr-step-list__n">{item.n}</span>
                <span className="cr-step-list__body">
                  <span className="cr-step-list__title">{item.title}</span>
                  <span className="cr-step-list__from">{item.from}</span>
                </span>
                <span className="cr-step-list__zone">{ZONE_LABEL[item.zone]}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="cr-clear">这份方案还没有能执行的步骤，换一个方案试试。</p>
        )}

        <p className="cr-switch">
          <button type="button" className="cr-link" onClick={() => navigate('#/create')}>
            回创作页，比较别的方案
          </button>
        </p>
      </div>

      {!canStart && total > 0 && plan.status !== 'followable' ? (
        <p className="cr-gate">先用「试过了，可以」确认那一处，再开始跟搭。</p>
      ) : null}

      <div className="ap-actions">
        {canStart ? (
          <Btn size="lg" onClick={() => setPhase('guide')}>
            {done > 0 ? `继续跟搭 · 第 ${done + 1} 步` : '开始跟搭'}
          </Btn>
        ) : (
          <Btn size="lg" disabled>
            {total === 0 ? '还没有可跟的步骤' : '先试过上面那一步'}
          </Btn>
        )}
      </div>
    </Screen>
  )
}
