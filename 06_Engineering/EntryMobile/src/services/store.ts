/**
 * 本地持久化：IndexedDB 为主，隐私模�?/ 老浏览器降级�?localStorage�? * 只存三类东西：拆解记录、作品档案、进行中�?Guide 任务�? */

import type { AssembleTask, TearRecord, Work } from '../domain/types'

export interface StoreShape {
  records: TearRecord
  works: Work
  tasks: AssembleTask
}

export type StoreName = keyof StoreShape

const DB_NAME = 'matter-bay'
const DB_VERSION = 1
const STORES: StoreName[] = ['records', 'works', 'tasks']
const LS_PREFIX = 'matter-bay:'

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    req.onupgradeneeded = () => {
      const db = req.result
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
    req.onblocked = () => resolve(null)
  })
  return dbPromise
}

function lsKey(store: StoreName, id?: string) {
  return LS_PREFIX + store + (id ? ':' + id : '')
}

function readLocal<T>(store: StoreName): T[] {
  try {
    const raw = localStorage.getItem(lsKey(store))
    return raw ? (JSON.parse(raw) as T[]) : []
  } catch {
    return []
  }
}

function writeLocal<T>(store: StoreName, list: T[]) {
  try {
    localStorage.setItem(lsKey(store), JSON.stringify(list))
  } catch {
    /* 空间不足时静默失败，界面仍有内存�?*/
  }
}

/** 数据变化事件：同一页面的多个组件据此重�?*/
export const STORE_EVENT = 'matter:store-changed'

function notify(store: StoreName) {
  try {
    window.dispatchEvent(new CustomEvent(STORE_EVENT, { detail: store }))
  } catch {
    /* ignore */
  }
}

export async function listAll<K extends StoreName>(store: K): Promise<StoreShape[K][]> {
  const db = await openDb()
  if (!db) return readLocal<StoreShape[K]>(store)
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly')
      const req = tx.objectStore(store).getAll()
      req.onsuccess = () => resolve((req.result ?? []) as StoreShape[K][])
      req.onerror = () => resolve(readLocal<StoreShape[K]>(store))
    } catch {
      resolve(readLocal<StoreShape[K]>(store))
    }
  })
}

export async function getOne<K extends StoreName>(
  store: K,
  id: string,
): Promise<StoreShape[K] | undefined> {
  const all = await listAll(store)
  return all.find((item) => item.id === id)
}

export async function putOne<K extends StoreName>(store: K, value: StoreShape[K]): Promise<void> {
  const db = await openDb()
  if (!db) {
    const list = readLocal<StoreShape[K]>(store).filter((item) => item.id !== value.id)
    list.push(value)
    writeLocal(store, list)
    notify(store)
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
  notify(store)
}

export async function removeOne<K extends StoreName>(store: K, id: string): Promise<void> {
  const db = await openDb()
  if (!db) {
    writeLocal(store, readLocal<StoreShape[K]>(store).filter((item) => item.id !== id))
    notify(store)
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
  notify(store)
}

/* ---------------- 针对性读�?---------------- */

export const listRecords = () => listAll('records')
export const listWorks = () => listAll('works')
export const listTasks = () => listAll('tasks')
export const saveRecord = (record: TearRecord) => putOne('records', record)
export const saveWork = (work: Work) => putOne('works', work)
export const saveTask = (task: AssembleTask) => putOne('tasks', task)

export function uid(prefix: string): string {
  const t = Date.now().toString(36)
  const r = Math.random().toString(36).slice(2, 7)
  return `${prefix}_${t}${r}`
}

export function now(): number {
  return Date.now()
}

/** 短时间显示：18:42 / 昨天 / 12-18 */
export function timeLabel(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  if (sameDay) return `${hh}:${mm}`
  const yesterday = new Date(today.getTime() - 86400000)
  if (d.toDateString() === yesterday.toDateString()) return '昨天'
  return `${d.getMonth() + 1}-${d.getDate()}`
}
