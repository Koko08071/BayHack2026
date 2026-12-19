import { useSyncExternalStore } from 'react'
import { projects } from './projects'

const namespace = 'matter.drawings.v1'
const ids = new Set(projects.map(p => p.id))
function read(key: string, initial: string[]): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(namespace + key) ?? 'null')
    if (Array.isArray(value)) return [...new Set<string>(value.filter(id => ids.has(id)))]
  } catch { /* The gallery still works when storage is unavailable. */ }
  return initial
}
let snapshot = {
  saved: read('.saved', ['handle', 'plane', 'snowman']),
  recent: read('.recent', []),
}
const listeners = new Set<() => void>()
function set(key: keyof typeof snapshot, value: string[]) {
  snapshot = { ...snapshot, [key]: value }
  try { localStorage.setItem(namespace + '.' + key, JSON.stringify(value)) } catch { /* Session only. */ }
  listeners.forEach(fn => fn())
}
function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => { listeners.delete(callback) }
}
export const useLibrary = () => useSyncExternalStore(subscribe, () => snapshot)
export function toggleSave(id: string) {
  const { saved } = snapshot
  set('saved', saved.includes(id) ? saved.filter(k => k !== id) : [id, ...saved])
}
export function rememberProject(id: string) {
  set('recent', [id, ...snapshot.recent.filter(k => k !== id)].slice(0, 16))
}
