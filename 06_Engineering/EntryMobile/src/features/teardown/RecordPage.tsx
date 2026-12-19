/**
 * 记录详情 / 交接视图（REQ-16）。
 *
 * 这一页是给「隔天再装」或「换个人来装」看的：
 * 先看拆前大图，再看下一件在哪、原来在哪；说不清的件单独置顶。
 * 所有改动都只改「现在放在哪 / 有没有确认」，不碰原位。
 */

import { useCallback, useEffect, useState } from 'react'
import { goBack, navigate } from '../../app/nav'
import { Btn, Chip, Empty, PageHead, Screen, Spinner, Toast, useToast } from '../../app/ui'
import { PREBUILT_RECORDS } from '../../data/prebuilt'
import { groupByTray, movePart, nextToInstall, removePart, updatePart } from '../../domain/teardown'
import type { TearPart, TearRecord } from '../../domain/types'
import { demoPhotoFor } from '../../services/preview'
import { STORE_EVENT, getOne, saveRecord, timeLabel } from '../../services/store'
import { OriginMap, RecordStatusChip, partZone, rotLabel, trayLabel } from './TeardownPage'
import './teardown.css'

/** 先查本机记录，再退回预制记录（路演素材直接可看） */
export async function loadRecord(id: string): Promise<TearRecord | undefined> {
  const stored = await getOne('records', id)
  if (stored) return stored
  return PREBUILT_RECORDS.find((record) => record.id === id)
}

export function RecordPage({ id }: { id: string }) {
  const [record, setRecord] = useState<TearRecord | null | undefined>(undefined)
  const [openId, setOpenId] = useState('')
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

  const commit = async (next: TearRecord, message: string) => {
    setRecord(next)
    await saveRecord(next)
    show(message)
  }

  if (record === undefined) {
    return (
      <Screen>
        <PageHead title="记录" onBack={() => goBack('#/')} />
        <Spinner label="正在打开记录" />
      </Screen>
    )
  }

  if (record === null) {
    return (
      <Screen>
        <PageHead title="记录" onBack={() => goBack('#/')} />
        <div className="ap-stack ap-gap-16">
          <Empty title="这条记录不在了" hint="可能已经被删掉。回首页看看别的记录。" />
          <Btn kind="primary" size="lg" full onClick={() => goBack('#/')}>
            回首页
          </Btn>
        </div>
      </Screen>
    )
  }

  const photo = record.photo ?? demoPhotoFor(record.id, record.buildId)
  const done = record.status === 'done'
  const next = nextToInstall(record)
  const groups = groupByTray(record)
  const uncertainParts = record.parts.filter((part) => part.uncertain)
  const installed = Math.min(record.cursor, record.parts.length)

  const move = (part: TearPart, tray: string) => {
    void commit(movePart(record, part.id, tray), `已改到 ${trayLabel(record, tray)}`)
  }

  const confirmPart = (part: TearPart) => {
    void commit(
      updatePart(record, part.id, { confirmed: true, uncertain: false }),
      '已标为确认',
    )
  }

  const drop = (part: TearPart) => {
    setOpenId('')
    void commit(removePart(record, part.id), '这条记录删掉了')
  }

  return (
    <Screen className="td-record-screen">
      <PageHead
        title={record.title}
        subtitle={record.purpose}
        onBack={() => goBack('#/')}
      />
      <div className="td-meta-row">
        <p className="td-meta">
          更新于 {timeLabel(record.updatedAt)} · 共 {record.parts.length} 件
          {installed > 0 ? ` · 已装回 ${installed} 件` : ''}
        </p>
        <RecordStatusChip status={record.status} />
      </div>

      <div className="ap-stack ap-gap-16 td-page">
        {done ? (
          <div className="ap-card td-banner td-banner--done">
            <p className="ap-card__title">这次复原已完成</p>
            <p className="ap-card__text">
              每一件都核对过了。记录留着，下次再拆可以照着来。
            </p>
          </div>
        ) : null}

        <div className="td-photo">
          <OriginMap photo={photo} parts={record.parts} cursor={record.cursor} />
          <div className="td-legend">
            <span className="td-legend__item">
              <i className="td-dot" aria-hidden="true" />
              记下的原位
            </span>
            <span className="td-legend__item">
              <i className="td-dot td-dot--warm" aria-hidden="true" />
              待确认
            </span>
            {installed > 0 ? (
              <span className="td-legend__item">
                <i className="td-dot td-dot--green" aria-hidden="true" />
                已装回
              </span>
            ) : null}
          </div>
          <p className="td-quiet">
            这张图是拆之前的样子。标记的位置就是每件原来的位置，不会因为换格而改变。
          </p>
        </div>

        {record.parts.length === 0 ? (
          <Empty title="这条记录里还没有零件" hint="回拆解页补记几件，再回来看交接视图。" />
        ) : (
          <>
            <section>
              <h2 className="ap-section-title">下一件</h2>
              {next ? (
                <div className="ap-card td-next">
                  <div className="td-next__main">
                    <p className="td-next__name">{next.name}</p>
                    <p className="td-next__line">
                      原位：{partZone(next, record.grid)} · 现在在{' '}
                      {trayLabel(record, next.tray)}
                    </p>
                    {next.note ? <p className="td-quiet td-mt-8">{next.note}</p> : null}
                  </div>
                  {next.uncertain ? <Chip tone="warm">待确认</Chip> : null}
                </div>
              ) : (
                <div className="ap-card">
                  <p className="ap-card__text">所有件都核对过了，可以开始装回去。</p>
                </div>
              )}
            </section>

            {uncertainParts.length > 0 ? (
              <section className="td-uncertain">
                <p className="td-uncertain__title">说不清的记录</p>
                <p className="td-uncertain__hint">
                  这些件的对应关系还没把握。装之前先对着图看一遍，能确认一条就确认一条。
                </p>
                <div className="ap-list">
                  {uncertainParts.map((part) => (
                    <PartRow
                      key={part.id}
                      part={part}
                      index={record.parts.indexOf(part)}
                      record={record}
                      open={openId === part.id}
                      onToggle={() => setOpenId(openId === part.id ? '' : part.id)}
                      onMove={(tray) => move(part, tray)}
                      onConfirm={() => confirmPart(part)}
                      onRemove={() => drop(part)}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <section>
              <h2 className="ap-section-title">按收纳格看</h2>
              {groups.map(({ slot, parts }) => {
                const list = parts.filter((part) => !part.uncertain)
                return (
                  <div key={slot.id} className="td-group">
                    <div className="td-group__head">
                      <span className="td-group__label">{slot.label}</span>
                      <span className="td-group__hint">{slot.hint}</span>
                      <span className="td-group__count">{parts.length} 件</span>
                    </div>
                    {list.length ? (
                      <div className="ap-list">
                        {list.map((part) => (
                          <PartRow
                            key={part.id}
                            part={part}
                            index={record.parts.indexOf(part)}
                            record={record}
                            open={openId === part.id}
                            onToggle={() => setOpenId(openId === part.id ? '' : part.id)}
                            onMove={(tray) => move(part, tray)}
                            onConfirm={() => confirmPart(part)}
                            onRemove={() => drop(part)}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="td-group__empty">这一格还空着。</p>
                    )}
                  </div>
                )
              })}
            </section>

            {record.notes ? <p className="td-quiet">备注：{record.notes}</p> : null}
          </>
        )}
      </div>

      <div className="ap-actions">
        {record.parts.length > 0 ? (
          <Btn
            kind="primary"
            size="lg"
            full
            onClick={() => navigate(`#/r/${record.id}/reassemble`)}
          >
            {done ? '再看一遍' : '装回去'}
          </Btn>
        ) : null}
        {record.buildId ? (
          <Btn
            kind="ghost"
            size="lg"
            full
            onClick={() => navigate(`#/p/${record.buildId}/teardown`)}
          >
            继续补记录
          </Btn>
        ) : null}
      </div>

      <Toast text={toast} />
    </Screen>
  )
}

function PartRow({
  part,
  index,
  record,
  open,
  onToggle,
  onMove,
  onConfirm,
  onRemove,
}: {
  part: TearPart
  index: number
  record: TearRecord
  open: boolean
  onToggle: () => void
  onMove: (tray: string) => void
  onConfirm: () => void
  onRemove: () => void
}) {
  return (
    <div className="td-part">
      <button
        type="button"
        className="ap-row"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${part.name}，点开看详情`}
      >
        <span className="td-part__no">{index + 1}</span>
        <span className="ap-row__main">
          <span className="ap-row__title">{part.name}</span>
          <span className="ap-row__sub">
            原位 {partZone(part, record.grid)} · {trayLabel(record, part.tray)}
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
      </button>

      {open ? (
        <div className="td-detail">
          <p className="td-detail__line">朝向：{rotLabel(part.origin.rot)}</p>
          {part.note ? <p className="td-detail__line">备注：{part.note}</p> : null}
          <div className="td-detail__block">
            <span className="td-detail__label">改收纳格</span>
            <div className="td-tray-mini">
              {record.slots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  className={`td-mini${part.tray === slot.id ? ' is-on' : ''}`}
                  aria-pressed={part.tray === slot.id}
                  onClick={() => onMove(slot.id)}
                >
                  {slot.label}
                </button>
              ))}
            </div>
          </div>
          <div className="td-detail__actions">
            <Btn
              kind="ghost"
              size="sm"
              disabled={part.confirmed && !part.uncertain}
              onClick={onConfirm}
            >
              标记已确认
            </Btn>
            <Btn kind="danger" size="sm" onClick={onRemove}>
              删除这条
            </Btn>
          </div>
        </div>
      ) : null}
    </div>
  )
}
