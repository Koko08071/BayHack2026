/**
 * 拆解记录页（REQ-15）：目标 → 留原样 → 逐件记录。
 *
 * 这一页只做三件事：
 *  1. 让用户选「这次为什么拆」，知道记录的范围；
 *  2. 留一张拆前的俯视图（没有照片就用程序画的示意图）；
 *  3. 图上点一点就记一件：它原来在哪、朝向怎样、现在进了哪个格子。
 *
 * 语气约束：不催、不替用户决定放哪个格；「说不准」的记录也允许先存下来。
 */

import { useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { AskDock } from '../../app/AskDock'
import type { AskCommandResult } from '../../app/AskDock'
import { goBack, navigate } from '../../app/nav'
import { Btn, Chip, Empty, PageHead, PhotoButton, Screen, Sheet, Toast, useToast } from '../../app/ui'
import { getBuild } from '../../data/builds'
import { DEFAULT_SLOTS, addPart, createRecord, zoneOf } from '../../domain/teardown'
import type { PartDef, PartKind, TearPart, TearRecord, TearSlot } from '../../domain/types'
import { findProject } from '../../projects'
import { fileToDataUrl } from '../../services/media'
import { demoPhotoFor } from '../../services/preview'
import { saveRecord, uid } from '../../services/store'
import './teardown.css'

/* ---------------- 供三个页面复用的小工具 ---------------- */

export const PURPOSE_OPTIONS: Array<{ id: string; label: string; hint: string; purpose: string }> = [
  { id: 'clean', label: '清洁', hint: '清掉缝里的灰', purpose: '拆下来清洁，清洁后按原样装回' },
  { id: 'check', label: '检查', hint: '看看里面到不到位', purpose: '检查内部件是否到位，再原样装回' },
  { id: 'parts', label: '腾出零件', hint: '拆几件给别的作品', purpose: '腾出零件给别的作品，剩下的按原样装回' },
  { id: 'restore', label: '准备复原', hint: '先拆一遍，之后照着装', purpose: '先拆一遍，准备之后照着记录装回' },
]

/** 拆解记录的状态文案 */
export const STATUS_LABEL: Record<TearRecord['status'], string> = {
  recording: '在拆',
  paused: '已暂停',
  reassembling: '复装中',
  done: '已完成',
}

export const STATUS_TONE: Record<TearRecord['status'], 'plain' | 'warm' | 'green' | 'blue'> = {
  recording: 'blue',
  paused: 'plain',
  reassembling: 'warm',
  done: 'green',
}

export function RecordStatusChip({ status }: { status: TearRecord['status'] }) {
  return <Chip tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Chip>
}

/** 朝向说成人话：不量角度，选最接近的那个 */
export function rotLabel(rot: number): string {
  const value = ((Math.round(rot) % 360) + 360) % 360
  if (value === 90) return '顺时针转 90°'
  if (value === 180) return '转 180°，倒过来'
  if (value === 270) return '逆时针转 90°（270°）'
  return '正放，不转'
}

export function trayLabel(record: TearRecord, tray: string): string {
  return record.slots.find((slot) => slot.id === tray)?.label ?? tray
}

/** 原位区域：优先用记录里写的，没写就按坐标算「左上 / 中央 / 右下」 */
export function partZone(part: TearPart, grid?: number): string {
  return part.origin.zone ?? zoneOf(part.origin.x, part.origin.y, grid)
}

/**
 * 初始参考图 + 全部原位标记（只读）。
 * 琥珀色虚线 = 说不准；绿色 = 已复装核对过；highlightId = 这一件，其余压暗。
 */
export function OriginMap({
  photo,
  parts,
  cursor = 0,
  highlightId,
}: {
  photo: string
  parts: TearPart[]
  cursor?: number
  highlightId?: string
}) {
  const crowded = crowdedNameIds(
    parts.map((part) => ({ id: part.id, x: part.origin.x, y: part.origin.y })),
  )
  return (
    <div className="td-map">
      <img className="td-map__img" src={photo} alt="拆之前的俯视参考图" />
      {parts.map((part, index) => {
        const current = part.id === highlightId
        const installed = parts.length - 1 - index < cursor
        const state = current ? 'current' : installed ? 'done' : part.uncertain ? 'uncertain' : 'normal'
        const dim = highlightId && !current ? ' td-pin--dim' : ''
        return (
          <span
            key={part.id}
            className={`td-pin td-pin--${state}${dim}`}
            style={{ left: `${part.origin.x * 100}%`, top: `${part.origin.y * 100}%` }}
            title={`${part.name} · 原位 ${partZone(part)}`}
          >
            <span className="td-pin__dot">{index + 1}</span>
            {part.id === highlightId || !crowded.has(part.id) ? (
              <span className="td-pin__name">{part.name}</span>
            ) : null}
            {part.uncertain ? <span className="td-pin__flag">待确认</span> : null}
          </span>
        )
      })}
    </div>
  )
}

/* ---------------- 本页内部类型 ---------------- */

interface DraftPart {
  key: string
  name: string
  kind: PartKind
  color?: string
  x: number
  y: number
  rot: number
  tray: string
  note: string
  uncertain: boolean
}

const ROTS: number[] = [0, 90, 180, 270]

function rotShort(rot: number): string {
  if (rot === 90) return '顺时针'
  if (rot === 180) return '倒过来'
  if (rot === 270) return '逆时针'
  return '不动'
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5
  return Math.max(0, Math.min(1, value))
}

/** 图上两个标记挨得太近时，只保留先记的那件的名称，避免文字叠成一团 */
function crowdedNameIds(points: Array<{ id: string; x: number; y: number }>): Set<string> {
  const hidden = new Set<string>()
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const dx = points[i].x - points[j].x
      const dy = (points[i].y - points[j].y) * 0.68
      if (Math.hypot(dx, dy) < 0.11) hidden.add(points[j].id)
    }
  }
  return hidden
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ w: image.naturalWidth || 1200, h: image.naturalHeight || 800 })
    image.onerror = () => resolve({ w: 1200, h: 800 })
    image.src = src
  })
}

export function TeardownPage({ buildId }: { buildId: string }) {
  const build = getBuild(buildId)
  const project = build ? findProject(buildId) : undefined
  const buildName = build ? project?.name ?? '这个作品' : '自定义实物'
  const slots: TearSlot[] = DEFAULT_SLOTS
  const candidates: PartDef[] = build?.parts ?? []

  const [step, setStep] = useState<'plan' | 'record'>('plan')
  const [intent, setIntent] = useState('')
  const [parts, setParts] = useState<DraftPart[]>([])
  const [photo, setPhoto] = useState(() => demoPhotoFor(`rec_${buildId}`, buildId, 'intact'))
  const [photoW, setPhotoW] = useState(1200)
  const [photoH, setPhotoH] = useState(800)
  const [draft, setDraft] = useState<DraftPart | null>(null)
  const [editingKey, setEditingKey] = useState('')
  const [saving, setSaving] = useState(false)
  const { toast, show } = useToast()
  const seq = useRef(0)

  const expected = build ? build.parts.reduce((sum, item) => sum + item.qty, 0) : 0
  const left = Math.max(0, expected - parts.length)
  const crowdedNames = crowdedNameIds(
    parts.map((part) => ({ id: part.key, x: part.x, y: part.y })),
  )

  const back = () => {
    if (build) navigate(`#/p/${buildId}`)
    else goBack('#/')
  }

  const pickPhoto = (file: File) => {
    void (async () => {
      try {
        const url = await fileToDataUrl(file)
        const size = await imageSize(url)
        setPhoto(url)
        setPhotoW(size.w)
        setPhotoH(size.h)
        show('换好了，这张图会跟着记录一起存')
      } catch {
        show('这张照片没读出来，再试一张')
      }
    })()
  }

  const onSurface = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = clamp01((event.clientX - rect.left) / rect.width)
    const y = clamp01((event.clientY - rect.top) / rect.height)
    seq.current += 1
    setEditingKey('')
    setDraft({
      key: `local_${seq.current}`,
      name: `零件 ${parts.length + 1}`,
      kind: 'brick',
      x,
      y,
      rot: 0,
      tray: slots[0].id,
      note: '',
      uncertain: false,
    })
  }

  const editPart = (part: DraftPart) => {
    setEditingKey(part.key)
    setDraft({ ...part })
  }

  const pickCandidate = (candidate: PartDef) => {
    setDraft((current) =>
      current
        ? { ...current, name: candidate.name, kind: candidate.kind, color: candidate.color }
        : current,
    )
  }

  const saveDraft = () => {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) return
    const next: DraftPart = { ...draft, name }
    setParts((current) =>
      editingKey
        ? current.map((part) => (part.key === editingKey ? next : part))
        : [...current, next],
    )
    setDraft(null)
    setEditingKey('')
  }

  const removeDraft = () => {
    if (!editingKey) return
    setParts((current) => current.filter((part) => part.key !== editingKey))
    setDraft(null)
    setEditingKey('')
    show('这条记录删掉了')
  }

  const finish = async () => {
    if (saving || parts.length === 0) return
    setSaving(true)
    try {
      const chosen = PURPOSE_OPTIONS.find((item) => item.id === intent)
      let record: TearRecord = createRecord({
        id: uid('rec'),
        title: buildName,
        purpose: chosen?.purpose ?? '拆下来记录位置，准备装回',
        buildId: build?.id,
        photo,
        photoW,
        photoH,
        grid: 3,
      })
      for (const part of parts) {
        record = addPart(record, {
          name: part.name,
          kind: part.kind,
          color: part.color,
          x: part.x,
          y: part.y,
          rot: part.rot,
          zone: zoneOf(part.x, part.y, 3),
          tray: part.tray,
          confirmed: true,
          uncertain: part.uncertain,
          note: part.note.trim() || undefined,
        })
      }
      await saveRecord(record)
      navigate(`#/r/${record.id}`)
    } catch {
      setSaving(false)
      show('保存没成功，页面还开着，再点一次')
    }
  }

  const onAsk = (text: string): AskCommandResult | null => {
    if (/(停|一半|先到这儿|保存|下次|明天)/.test(text)) {
      return {
        reply:
          '记到哪儿都能先存。点「先拆到这儿」就保存，剩下的下次接着记。没记完不算失败，记录还在。',
      }
    }
    if (/(格|放哪|放哪儿|收纳)/.test(text)) {
      return {
        reply:
          '三个格怎么用没有规定。可以按键区放、按大小放，或者按拆的顺序放。只要这条记录写着它在哪一格，之后都能找回来。',
      }
    }
    if (/(朝向|转|方向|反了)/.test(text)) {
      return {
        reply:
          '朝向不用量角度。看着它相对拆前转了多少，选 0°、90°、180°、270° 里最接近的那个就行；拿不准就标成待确认。',
      }
    }
    if (/(不确定|记不清|忘了|说不清|拿不准)/.test(text)) {
      return {
        reply: '拿不准的也先记下来，标成「说不太准」。交接时这类件会单独列在最前面，比空着更安全。',
      }
    }
    return null
  }

  if (step === 'plan') {
    return (
      <Screen>
        <PageHead
          title={buildName}
          subtitle={build ? build.sourceLabel : '不在图纸库里的实物'}
          onBack={back}
        />
        <div className="ap-stack ap-gap-16">
          <p className="td-lead">拆之前留个底：每件原来在哪、朝向怎样、现在放进哪个格子。装回去时照着看。</p>

          <h2 className="ap-section-title">这次为什么拆</h2>
          <div className="td-purposes">
            {PURPOSE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`td-purpose${intent === option.id ? ' is-on' : ''}`}
                aria-pressed={intent === option.id}
                onClick={() => setIntent(option.id)}
              >
                <span className="td-purpose__label">{option.label}</span>
                <span className="td-purpose__hint">{option.hint}</span>
              </button>
            ))}
          </div>

          <div className="ap-card">
            <p className="ap-card__title">这次会记什么</p>
            <p className="ap-card__text">
              每件拆下来的东西，记三件事：原来在什么位置、朝向哪边、现在放进哪个格子。拆到哪儿记到哪儿，没拆完也能先存。之后按这条记录装回去。
            </p>
          </div>

          {!intent ? <p className="td-quiet">先选一个目的，再往下走。</p> : null}
        </div>

        <div className="ap-actions">
          <Btn kind="primary" size="lg" full disabled={!intent} onClick={() => setStep('record')}>
            开始记录
          </Btn>
        </div>
        <Toast text={toast} />
        <AskDock
          title="问小搭 · 拆之前"
          context={`用户在拆「${buildName}」，正准备逐件记录。三个收纳格是 A/B/C。回答要短、克制，不替用户决定放哪一格，只帮他把「原来在哪、现在在哪、朝向如何」说清楚。`}
          quick={['三个格怎么用', '朝向怎么记', '记到一半能停吗']}
          onCommand={onAsk}
          offset={112}
        />
      </Screen>
    )
  }

  return (
    <Screen>
      <PageHead
        title="记下这一件"
        subtitle={buildName}
        onBack={() => setStep('plan')}
        right={<Chip tone="warm">已记 {parts.length} 件</Chip>}
      />

      <div className="ap-stack ap-gap-16 td-page">
        <h2 className="ap-section-title">留原样</h2>
        <div className="td-map-head">
          <p className="td-quiet">点图上任意位置，就在那儿记一件。先点，再填。</p>
          <PhotoButton onPick={pickPhoto}>换成我拍的照片</PhotoButton>
        </div>

        <div className="td-map td-map--tap">
          <img className="td-map__img" src={photo} alt="拆之前的俯视参考图" />
          <button
            type="button"
            className="td-map__hit"
            aria-label="在参考图上点一下，记录这一件"
            onClick={onSurface}
          />
          {parts.map((part, index) => (
            <button
              key={part.key}
              type="button"
              className={`td-pin${part.uncertain ? ' td-pin--uncertain' : ''}`}
              style={{ left: `${part.x * 100}%`, top: `${part.y * 100}%` }}
              onClick={() => editPart(part)}
              aria-label={`第 ${index + 1} 件，${part.name}，点开修改`}
            >
              <span className="td-pin__dot">{index + 1}</span>
              {!crowdedNames.has(part.key) ? (
                <span className="td-pin__name">{part.name}</span>
              ) : null}
              {part.uncertain ? <span className="td-pin__flag">待确认</span> : null}
            </button>
          ))}
        </div>

        <div className="td-legend">
          <span className="td-legend__item">
            <i className="td-dot" aria-hidden="true" />
            记下的位置
          </span>
          <span className="td-legend__item">
            <i className="td-dot td-dot--warm" aria-hidden="true" />
            说不准，待确认
          </span>
        </div>
        <p className="td-quiet">这张图会跟着记录走。交接的人先看它，再听你说。</p>

        <h2 className="ap-section-title">已记录的件</h2>
        {parts.length === 0 ? (
          <Empty title="还没有记录" hint="在图上点一下，记下第一件。只记一件也能先存。" />
        ) : (
          slots.map((slot) => {
            const list = parts.filter((part) => part.tray === slot.id)
            return (
              <section key={slot.id} className="td-group">
                <div className="td-group__head">
                  <span className="td-group__label">{slot.label}</span>
                  <span className="td-group__hint">{slot.hint}</span>
                  <span className="td-group__count">{list.length} 件</span>
                </div>
                {list.length ? (
                  <div className="ap-list">
                    {list.map((part) => {
                      const index = parts.indexOf(part)
                      return (
                        <button
                          key={part.key}
                          type="button"
                          className="ap-row"
                          onClick={() => editPart(part)}
                        >
                          <span className="td-part__no">{index + 1}</span>
                          <span className="ap-row__main">
                            <span className="ap-row__title">{part.name}</span>
                            <span className="ap-row__sub">
                              {zoneOf(part.x, part.y, 3)} · {rotLabel(part.rot)}
                            </span>
                          </span>
                          <span className="ap-row__side">
                            {part.uncertain ? <Chip tone="warm">待确认</Chip> : '修改'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <p className="td-group__empty">这一格还空着。</p>
                )}
              </section>
            )
          })
        )}

        {expected > 0 ? (
          <p className="td-quiet">
            说明书上一共 {expected} 件。
            {left > 0 ? `还有 ${left} 件没记录。` : '清单上的件都记过了，可以再核对一遍。'}
          </p>
        ) : (
          <p className="td-quiet">没有对照清单。拆到哪儿记到哪儿，剩下的可以之后再补。</p>
        )}

        <p className="td-quiet td-quiet--center">至少记一件才能保存。</p>
      </div>

      <div className="ap-actions">
        <Btn
          kind="primary"
          size="lg"
          full
          disabled={parts.length === 0 || saving}
          onClick={() => void finish()}
        >
          {saving ? '正在保存…' : '先拆到这儿'}
        </Btn>
      </div>

      <Sheet
        open={draft !== null}
        onClose={() => {
          setDraft(null)
          setEditingKey('')
        }}
        title={editingKey ? '改这一条' : '记下这一件'}
        footer={
          <div className="td-sheet-actions">
            <Btn
              kind="primary"
              size="lg"
              full
              disabled={!draft?.name.trim()}
              onClick={saveDraft}
            >
              {editingKey ? '保存修改' : '记下这一件'}
            </Btn>
          </div>
        }
      >
        {draft ? (
          <div className="ap-stack ap-gap-20 td-form">
            <div className="ap-field">
              <span className="ap-label">这是什么件</span>
              {candidates.length ? (
                <div className="td-chips">
                  {candidates.map((candidate) => (
                    <button
                      key={candidate.id}
                      type="button"
                      className={`td-chip${draft.name === candidate.name ? ' is-on' : ''}`}
                      onClick={() => pickCandidate(candidate)}
                    >
                      {candidate.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <input
                className="ap-input"
                value={draft.name}
                onChange={(event) =>
                  setDraft((current) =>
                    current ? { ...current, name: event.target.value } : current,
                  )
                }
                placeholder="比如：左键帽 / 上壳"
                aria-label="零件名称"
              />
            </div>

            <div className="ap-field">
              <span className="ap-label">放在哪个格子</span>
              <div className="td-tray-btns">
                {slots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    className={`td-choice${draft.tray === slot.id ? ' is-on' : ''}`}
                    aria-pressed={draft.tray === slot.id}
                    onClick={() =>
                      setDraft((current) =>
                        current ? { ...current, tray: slot.id } : current,
                      )
                    }
                  >
                    <span className="td-choice__main">{slot.label}</span>
                    <span className="td-choice__sub">{slot.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="ap-field">
              <span className="ap-label">朝向</span>
              <div className="td-rot-btns">
                {ROTS.map((rot) => (
                  <button
                    key={rot}
                    type="button"
                    className={`td-choice td-choice--rot${draft.rot === rot ? ' is-on' : ''}`}
                    aria-pressed={draft.rot === rot}
                    onClick={() =>
                      setDraft((current) => (current ? { ...current, rot } : current))
                    }
                  >
                    <span className="td-choice__main">{rot}°</span>
                    <span className="td-choice__sub">{rotShort(rot)}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className={`td-toggle${draft.uncertain ? ' is-on' : ''}`}
              aria-pressed={draft.uncertain}
              onClick={() =>
                setDraft((current) =>
                  current ? { ...current, uncertain: !current.uncertain } : current,
                )
              }
            >
              <span>这件我说不太准</span>
              <span className="td-toggle__sub">记录先留着，交接时会单独列出来核对</span>
            </button>

            <div className="ap-field">
              <span className="ap-label">备注（可以不写）</span>
              <textarea
                className="ap-textarea"
                rows={2}
                value={draft.note}
                onChange={(event) =>
                  setDraft((current) =>
                    current ? { ...current, note: event.target.value } : current,
                  )
                }
                placeholder="比如：左键帽，边缘有磕碰"
              />
            </div>

            <p className="td-quiet">原位：{zoneOf(draft.x, draft.y, 3)} · 换格子不会改变原位。</p>

            {editingKey ? (
              <Btn kind="danger" size="md" full onClick={removeDraft}>
                删除这条
              </Btn>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      <Toast text={toast} />
    </Screen>
  )
}
