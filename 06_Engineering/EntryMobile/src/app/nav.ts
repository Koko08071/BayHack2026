/** 导航工具：所有跳转都走 hash，方便刷新与分享 */

export function currentHash(): string {
  return window.location.hash || '#/'
}

export function navigate(hash: string): void {
  if (window.location.hash === hash) return
  window.location.hash = hash
  window.scrollTo({ top: 0 })
}

export function goBack(fallback = '#/'): void {
  if (window.history.length > 1) {
    window.history.back()
    return
  }
  navigate(fallback)
}

/** 回到首页某个 tab */
export function goHome(tab: 'drawings' | 'create' | 'mine' = 'drawings'): void {
  navigate(tab === 'create' ? '#/create' : tab === 'mine' ? '#/mine' : '#/')
}