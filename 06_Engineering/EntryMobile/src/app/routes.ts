/** 路由：全部走 hash，刷新与直接分享都能回到同一页 */

export type TabKey = 'drawings' | 'create' | 'mine'

export type Route =
  | { name: 'home'; tab: TabKey }
  | { name: 'project'; id: string }
  | { name: 'assemble'; id: string }
  | { name: 'teardown'; id: string }
  | { name: 'record'; id: string }
  | { name: 'reassemble'; id: string }
  | { name: 'create-run'; planId: string }
  | { name: 'scene'; id: string }
  | { name: 'showcase'; id: string }
  | { name: 'setting' }

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/\/+$/, '') || '/'
  const parts = path.split('/').filter(Boolean)

  if (parts.length === 0) return { name: 'home', tab: 'drawings' }
  if (parts[0] === 'create' && parts.length === 1) return { name: 'home', tab: 'create' }
  if (parts[0] === 'mine' && parts.length === 1) return { name: 'home', tab: 'mine' }
  if (parts[0] === 'setting') return { name: 'setting' }

  if (parts[0] === 'p' && parts[1]) {
    if (parts[2] === 'assemble') return { name: 'assemble', id: parts[1] }
    if (parts[2] === 'teardown') return { name: 'teardown', id: parts[1] }
    return { name: 'project', id: parts[1] }
  }

  if (parts[0] === 'r' && parts[1]) {
    if (parts[2] === 'reassemble') return { name: 'reassemble', id: parts[1] }
    return { name: 'record', id: parts[1] }
  }

  if (parts[0] === 'create' && parts[1]) return { name: 'create-run', planId: parts[1] }
  if (parts[0] === 'scene' && parts[1]) return { name: 'scene', id: parts[1] }
  if (parts[0] === 'w' && parts[1]) return { name: 'showcase', id: parts[1] }

  return { name: 'home', tab: 'drawings' }
}

export function toHash(route: Route): string {
  switch (route.name) {
    case 'home':
      return route.tab === 'create' ? '#/create' : route.tab === 'mine' ? '#/mine' : '#/'
    case 'project':
      return `#/p/${route.id}`
    case 'assemble':
      return `#/p/${route.id}/assemble`
    case 'teardown':
      return `#/p/${route.id}/teardown`
    case 'record':
      return `#/r/${route.id}`
    case 'reassemble':
      return `#/r/${route.id}/reassemble`
    case 'create-run':
      return `#/create/${route.planId}`
    case 'scene':
      return `#/scene/${route.id}`
    case 'showcase':
      return `#/w/${route.id}`
    case 'setting':
      return '#/setting'
  }
}