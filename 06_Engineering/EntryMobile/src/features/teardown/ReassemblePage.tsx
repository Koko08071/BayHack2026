/**
 * 按记录复装（REQ-18）：后拆的先装。
 *
 * 每一件一屏：去哪个格取、原来在哪、朝向如何。装完记号，再进入下一件。
 * 全部装完不直接宣布完成，先让用户「与拆前对照」；确认后才算复原完成。
 */

import { useCallback, useEffect, useState } from 'react'
import { goHome, navigate } from '../../app/nav'
import {
  Btn,
  Chip,
  Empty,
  PageHead,
  Ring,
  Screen,
  Sheet,
  Spinner,
  Toast,
  useToast,
} from '../../app/ui'
import {
  isReassemblyDone,
  markInstalled,
  reassemblyQueue,
  updatePart,
} from '../../domain/teardown'
import type { TearPart, TearRecord } from '../../domain/types'
import { demoPhotoFor } from '../../services/preview'
import { STORE_EVENT, saveRecord } from '../../services/store'
import { loadRecord } from './RecordPage'
import {
  OriginMap,
  RecordStatusChip,
  partZone,
  rotLabel,
  trayLabel,
} from './TeardownPage'
import './teardown.css'

interface FixState {
  part: TearPart
  tray: string
  uncertain: boolean
  note: string
}

export function ReassemblePage({ id }: { id: string }) {
  const [record, setRecord] = useState<TearRecord | null | undefined>(undefined)
  const [fix, setFix] = useState<FixState | null>(null)
  const [saving, setSaving] = useState(false)
  const { toast, show } = useToast()

  const load = useCallback(async () => {
    const found = await loadRecord(id)
    setRecord(found ?? null)
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const refresh = () => {
      void load()
    }
    window.addEventListener(STORE_EVENT, refresh)
    return () => window.removeEventListener(STORE_EVENT, refresh)
  }, [load])

  if (record === undefined) {
    return (
      <Screen>
        <PageHead title="装回去" onBack={() => goHome()} />
        <Spinner label="正在打开记录" />
      </Screen>
    )
  }

  if (record === null) {
    return (
      <Screen>
        <PageHead title="装回去" onBack={() => goHome()} />
        <div className="ap-stack ap-gap-16">
          <Empty title="这条记录不在了" hint="可能已经被删掉。回首页看看别的记录。" />
          <Btn kind="primary" size="lg" full onClick={() => goHome()}>
            回首页
          </Btn>
        </div>
      </Screen>
    )
  }

  if (record.parts.length === 0) {
    return (
      <Screen>
        <PageHead title="装回去" subtitle={record.title} onBack={() => navigate(`#/r/${record.id}`)} />
        <div className="ap-stack ap-gap-16">
          <Empty title="这条记录里还没有零件" hint="先回记录页补记几件，再按记录装回去。" />
          <Btn kind="primary" size="lg" full onClick={() => navigate(`#/r/${record.id}`)}>
            回记录页
          </Btn>
        </div>
      </Screen>
    )
  }

  const photo = record.photo ?? demoPhotoFor(record.id, record.buildId)
  const total = record.parts.length
  const installed = Math.min(record.cursor, total)

  if (record.status === 'done') {
    return <FinishView record={record} />
  }

  if (isReassemblyDone(record)) {
    return (
      <CheckView
        record={record}
        photo={photo}
        onBack={() => navigate(`#/r/${record.id}`)}
        onConfirm={() => {
          const next: TearRecord = {
            ...record,
            status: 'done',
            cursor: Math.max(record.cursor, record.parts.length),
            updatedAt: Date.now(),
          }
          setRecord(next)
          void saveRecord(next)
        }}
      />
    )
  }

  const current = reassemblyQueue(record)[0]
  if (!current) {
    return (
      <Screen>
        <PageHead title="装回去" subtitle={record.title} onBack={() => navigate(`#/r/${record.id}`)} />
        <Empty title="没有待装的件" hint="这条记录里的件都已经核对过了。" />
      </Screen>
    )
  }

  const pct = total ? Math.round((installed / total) * 100) : 0

  const install = async () => {
    if (saving) return
    setSaving(true)
    const moved = markInstalled(record, current.id)
    const next: TearRecord = isReassemblyDone(moved)
      ? { ...moved, status: 'reassembling' }
      : moved
    setRecord(next)
    await saveRecord(next)
    setSaving(false)
    show(isReassemblyDone(next) ? '都装好了，来对一遍' : '记下了，接着下一件')
  }

  const openFix = () => {
    setFix({
      part: current,
      tray: current.tray,
      uncertain: Boolean(current.uncertain),
      note: current.note ?? '',
    })
  }

  const saveFix = async () => {
    if (!fix) return
    const next = updatePart(record, fix.part.id, {
      tray: fix.tray,
      uncertain: fix.uncertain,
      note: fix.note.trim() || undefined,
    })
    setRecord(next)
    setFix(null)
    await saveRecord(next)
    show('改好了，按新的记录来')
  }

  return (
    <Screen>
      <PageHead
        title="装回去"
        subtitle={record.title}
        onBack={() => navigate(`#/r/${record.id}`)}
        right={<RecordStatusChip status={record.status} />}
      />

      <div className="td-progress">
        <Ring pct={pct} size={46} />
        <div className="td-progress__text">
          <p className="td-progress__num">
            {installed} / {total}
          </p>
          <p className="td-progress__label">已核对</p>
        </div>
        <span className="ap-grow" />
        {current.uncertain ? <Chip tone="warm">这一件待确认</Chip> : null}
      </div>

      <div className="ap-stack ap-gap-16 td-page td-page--actions">
        <h2 className="ap-section-title td-section-tight">这一件</h2>
        <div className="ap-card td-now">
          <p className="td-now__name">{current.name}</p>
          <p className="td-now__tray">
            现在在 <strong>{trayLabel(record, current.tray)}</strong>，去那一格取这一件。
          </p>
        </div>

        <OriginMap
          photo={photo}
          parts={record.parts}
          cursor={record.cursor}
          highlightId={current.id}
        />
        <div className="td-legend">
          <span className="td-legend__item">
            <i className="td-dot" aria-hidden="true" />
            这一件
          </span>
          <span className="td-legend__item">
            <i className="td-dot td-dot--warm" aria-hidden="true" />
            待确认
          </span>
          <span className="td-legend__item">
            <i className="td-dot td-dot--green" aria-hidden="true" />
            已装回
          </span>
        </div>

        <div className="ap-card td-facts">
          <div className="td-facts__row">
            <span>原位</span>
            <span>{partZone(current, record.grid)}</span>
          </div>
          <div className="td-facts__row">
            <span>朝向</span>
            <span>{rotLabel(current.origin.rot)}</span>
          </div>
          {current.note ? <p className="td-facts__note">{current.note}</p> : null}
        </div>
      </div>

      <div className="td-actions">
        <div className="td-actions__sub">
          <Btn kind="quiet" size="md" onClick={openFix}>
            看不清 / 记录有误
          </Btn>
        </div>
        <Btn kind="primary" size="lg" full disabled={saving} onClick={() => void install()}>
          {saving ? '记下了…' : '装好了，核对下一件'}
        </Btn>
      </div>

      <Sheet
        open={fix !== null}
        onClose={() => setFix(null)}
        title="这一条的记录"
        footer={
          <div className="td-sheet-actions">
            <Btn kind="primary" size="lg" full onClick={() => void saveFix()}>
              保存修正
            </Btn>
          </div>
        }
      >
        {fix ? (
          <div className="ap-stack ap-gap-20 td-form">
            <div className="ap-card">
              <p className="ap-card__title">{fix.part.name}</p>
              <p className="ap-card__text">
                原位：{partZone(fix.part, record.grid)} · 朝向：
                {rotLabel(fix.part.origin.rot)}
              </p>
            </div>

            <div className="ap-field">
              <span className="ap-label">现在放在哪个格子</span>
              <div className="td-tray-btns">
                {record.slots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    className={`td-choice${fix.tray === slot.id ? ' is-on' : ''}`}
                    aria-pressed={fix.tray === slot.id}
                    onClick={() =>
                      setFix((current) => (current ? { ...current, tray: slot.id } : current))
                    }
                  >
                    <span className="td-choice__main">{slot.label}</span>
                    <span className="td-choice__sub">{slot.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className={`td-toggle${fix.uncertain ? ' is-on' : ''}`}
              aria-pressed={fix.uncertain}
              onClick={() =>
                setFix((current) =>
                  current ? { ...current, uncertain: !current.uncertain } : current,
                )
              }
            >
              <span>这一件我还没把握</span>
              <span className="td-toggle__sub">标记成待确认，交接和对照时会单独列出来</span>
            </button>

            <div className="ap-field">
              <span className="ap-label">备注</span>
              <textarea
                className="ap-textarea"
                rows={3}
                value={fix.note}
                onChange={(event) =>
                  setFix((current) =>
                    current ? { ...current, note: event.target.value } : current,
                  )
                }
                placeholder="写一句给下次的自己：比如「左边那枚有点松」"
              />
            </div>

            <p className="td-quiet">改的是记录，不是原位。原位以拆前那张图为准。</p>
          </div>
        ) : null}
      </Sheet>

      <Toast text={toast} />
    </Screen>
  )
}

function CheckView({
  record,
  photo,
  onBack,
  onConfirm,
}: {
  record: TearRecord
  photo: string
  onBack: () => void
  onConfirm: () => void
}) {
  const uncertainParts = record.parts.filter((part) => part.uncertain)
  const unconfirmed = record.parts.filter((part) => !part.confirmed)

  return (
    <Screen>
      <PageHead
        title="与拆前对照"
        subtitle="都装好了，最后对一遍"
        onBack={onBack}
        right={<RecordStatusChip status={record.status} />}
      />

      <div className="ap-stack ap-gap-16 td-page td-page--actions">
        <p className="td-lead">
          对照拆前那张图，一件一件看：位置对不对、朝向对不对。有不对的，先回记录页改，再回来确认。
        </p>

        <OriginMap
          photo={photo}
          parts={record.parts}
          cursor={Math.max(record.cursor, record.parts.length)}
        />

        <h2 className="ap-section-title">所有零件 · {record.parts.length} 件</h2>
        <div className="ap-list">
          {record.parts.map((part, index) => (
            <div key={part.id} className="td-check">
              <span className="td-part__no">{index + 1}</span>
              <span className="ap-row__main">
                <span className="ap-row__title">{part.name}</span>
                <span className="ap-row__sub">
                  {partZone(part, record.grid)} · {trayLabel(record, part.tray)} ·{' '}
                  {rotLabel(part.origin.rot)}
                </span>
              </span>
              <span className="ap-row__side">
                {part.uncertain ? (
                  <Chip tone="warm">待确认</Chip>
                ) : part.confirmed ? (
                  <Chip tone="green">已核对</Chip>
                ) : (
                  <Chip>未核对</Chip>
                )}
              </span>
            </div>
          ))}
        </div>

        {uncertainParts.length > 0 ? (
          <div className="ap-card td-banner td-banner--warm">
            <p className="ap-card__title">还有 {uncertainParts.length} 件说不准</p>
            <p className="ap-card__text">
              {uncertainParts.map((part) => part.name).join('、')}
              。这些件的位置或朝向还没把握，装的时候要格外看一眼。
            </p>
          </div>
        ) : null}

        {unconfirmed.length > 0 ? (
          <div className="ap-card">
            <p className="ap-card__title">还有 {unconfirmed.length} 件没核对</p>
            <p className="ap-card__text">
              {unconfirmed.map((part) => part.name).join('、')}
            </p>
          </div>
        ) : null}
      </div>

      <div className="td-actions">
        <div className="td-actions__sub">
          <Btn kind="quiet" size="md" onClick={onBack}>
            回记录页改
          </Btn>
        </div>
        <Btn kind="primary" size="lg" full onClick={onConfirm}>
          确认复原
        </Btn>
      </div>
    </Screen>
  )
}

function FinishView({ record }: { record: TearRecord }) {
  return (
    <Screen>
      <div className="td-finish">
        <p className="td-finish__mark">完成</p>
        <p className="td-finish__text">
          这次复原已完成。{record.parts.length} 件都核对过了，记录留着。
        </p>
        <p className="td-finish__hint">之后想再做点什么，随时可以开始，不用现在决定。</p>
      </div>
      <div className="ap-actions">
        <Btn kind="primary" size="lg" full onClick={() => goHome()}>
          完成
        </Btn>
        <Btn
          kind="ghost"
          size="lg"
          full
          onClick={() => navigate(`#/r/${record.id}`)}
        >
          保留记录
        </Btn>
      </div>
    </Screen>
  )
}
