/**
 * 拆解记录：把「拆下来的东西放在哪、原来在哪、朝向如何」变成可交接的数据。
 *
 * 设计要点（PRD REQ-15 / 16 / 18）：
 *  - 原位（origin）一旦记录就不因为移动收纳格而改变；
 *  - 收纳位置（tray）可以随时更正；
 *  - 说不清的记录单独标记 uncertain，交接时优先提示；
 *  - 复装顺序是拆解顺序的逆序（后拆的先装回）。
 */

import type { PartKind, TearPart, TearRecord, TearSlot, TearSummary } from './types'

export interface NewPartInput {
  name: string
  kind: PartKind
  color?: string
  x: number
  y: number
  rot?: number
  zone?: string
  tray: string
  confirmed?: boolean
  uncertain?: boolean
  note?: string
}

export interface NewRecordInput {
  title: string
  purpose: string
  buildId?: string
  photo?: string
  photoW?: number
  photoH?: number
  grid?: number
  slots?: TearSlot[]
  notes?: string
  id: string
  at?: number
}

export const DEFAULT_SLOTS: TearSlot[] = [
  { id: 'tray_a', label: 'A 格', hint: '先拆下的' },
  { id: 'tray_b', label: 'B 格', hint: '成组的' },
  { id: 'tray_c', label: 'C 格', hint: '细小的' },
]

export function createRecord(input: NewRecordInput): TearRecord {
  const at = input.at ?? Date.now()
  return {
    id: input.id,
    title: input.title,
    purpose: input.purpose,
    buildId: input.buildId,
    createdAt: at,
    updatedAt: at,
    status: 'recording',
    photo: input.photo,
    photoW: input.photoW,
    photoH: input.photoH,
    grid: input.grid,
    slots: input.slots ?? DEFAULT_SLOTS,
    parts: [],
    cursor: 0,
    notes: input.notes,
  }
}

let partSeq = 0

export function addPart(record: TearRecord, input: NewPartInput, at = Date.now()): TearRecord {
  partSeq += 1
  const part: TearPart = {
    id: `p_${at.toString(36)}_${partSeq}`,
    name: input.name,
    kind: input.kind,
    color: input.color,
    origin: {
      x: clamp01(input.x),
      y: clamp01(input.y),
      rot: input.rot ?? 0,
      zone: input.zone,
    },
    tray: input.tray,
    removedAt: at,
    confirmed: input.confirmed ?? true,
    uncertain: input.uncertain,
    note: input.note,
  }
  return { ...record, parts: [...record.parts, part], updatedAt: at }
}

export function updatePart(
  record: TearRecord,
  partId: string,
  patch: Partial<Omit<TearPart, 'id'>>,
  at = Date.now(),
): TearRecord {
  return {
    ...record,
    updatedAt: at,
    parts: record.parts.map((part) => (part.id === partId ? { ...part, ...patch } : part)),
  }
}

/** 只改「现在放在哪」，原位保持不变 */
export function movePart(record: TearRecord, partId: string, tray: string, at = Date.now()): TearRecord {
  return updatePart(record, partId, { tray }, at)
}

export function removePart(record: TearRecord, partId: string, at = Date.now()): TearRecord {
  return { ...record, parts: record.parts.filter((p) => p.id !== partId), updatedAt: at }
}

export function summarize(record: TearRecord): TearSummary {
  const remaining = reassemblyQueue(record)
  return {
    total: record.parts.length,
    removed: record.parts.length,
    uncertain: record.parts.filter((p) => p.uncertain).length,
    next: remaining[0],
    remaining,
  }
}

/** 复装队列：后拆的先装回；已核对过的从队首移除 */
export function reassemblyQueue(record: TearRecord): TearPart[] {
  const reversed = [...record.parts].reverse()
  return reversed.slice(Math.min(record.cursor, reversed.length))
}

export function nextToInstall(record: TearRecord): TearPart | undefined {
  return reassemblyQueue(record)[0]
}

/** 装回一件：cursor 前进，并把该件标记为已核对 */
export function markInstalled(record: TearRecord, partId: string, at = Date.now()): TearRecord {
  const queue = reassemblyQueue(record)
  const head = queue[0]
  if (!head || head.id !== partId) {
    return updatePart(record, partId, { confirmed: true }, at)
  }
  const cursor = record.cursor + 1
  return {
    ...updatePart(record, partId, { confirmed: true }, at),
    cursor,
    status: cursor >= record.parts.length ? 'done' : 'reassembling',
    updatedAt: at,
  }
}

export function isReassemblyDone(record: TearRecord): boolean {
  return record.parts.length > 0 && record.cursor >= record.parts.length
}

export function groupByTray(record: TearRecord): Array<{ slot: TearSlot; parts: TearPart[] }> {
  return record.slots.map((slot) => ({
    slot,
    parts: record.parts.filter((p) => p.tray === slot.id),
  }))
}

/** 归一化坐标 → 「左上 / 中央 / 右下」这类人话，交接时不用看代码 */
export function zoneOf(x: number, y: number, grid = 3): string {
  const g = Math.max(2, Math.min(6, Math.round(grid)))
  const col = Math.min(g - 1, Math.max(0, Math.floor(x * g)))
  const row = Math.min(g - 1, Math.max(0, Math.floor(y * g)))
  const v = ['上', '中', '下']
  const h = ['左', '中', '右']
  const pick = (arr: string[], i: number, n: number) => {
    if (n === 3) return arr[i]
    return arr[Math.round((i / Math.max(1, n - 1)) * 2)]
  }
  const vert = pick(v, row, g)
  const horiz = pick(h, col, g)
  return vert === '中' && horiz === '中' ? '中央' : horiz + vert
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.5
  return Math.max(0, Math.min(1, v))
}
