/**
 * 渲染服务地址：队友的 3D 页面（glb 由他们渲染），我们用 iframe 嵌进来。
 *
 * 现实约束：跨域 iframe 读不到对方 DOM，所以只有两种控制方式：
 *   1. postMessage  —— 推荐，队友在 relay 模式下监听即可（见 docs/HANDOFF.md）
 *   2. URL 参数     —— 队友若支持 ?step=N，可以用 reload 方式切换（会闪，不推荐）
 *
 * 地址来源优先级：?stage=<url> → localStorage → 默认队友地址。
 */

export const STAGE_URL_KEY = 'matter.stage.url'

/**
 * entry 自带 public/display.html，默认不连远程，保持现有体验；
 * 只有用户显式填了地址（或 URL 上带 ?stage=）才切到队友的渲染页。
 */
export const DEFAULT_STAGE_URL = ''

export function readStageUrl(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('stage')
    if (fromUrl) {
      localStorage.setItem(STAGE_URL_KEY, fromUrl)
      return fromUrl
    }
    const stored = localStorage.getItem(STAGE_URL_KEY)
    return stored === null ? DEFAULT_STAGE_URL : stored
  } catch {
    return DEFAULT_STAGE_URL
  }
}

export function writeStageUrl(url: string): void {
  try {
    // 空字符串表示「显式禁用 iframe」，要与「从未设置过」区分开
    localStorage.setItem(STAGE_URL_KEY, url)
  } catch {
    /* ignore */
  }
}

/**
 * 把「已完成几步」告诉渲染页。
 * 队友在 relay 模式下加这几行就能收到：
 *   window.addEventListener('message', (e) => {
 *     if (e.data && e.data.type === 'matter:step') setStep(e.data.step)
 *   })
 */
export function postStep(frame: HTMLIFrameElement | null, step: number, total: number): void {
  try {
    frame?.contentWindow?.postMessage({ type: 'matter:step', step, total }, '*')
  } catch {
    /* 对方还没加载好就忽略 */
  }
}

/** 完成时再发一条，方便对方播自己的收尾动画 */
export function postDone(frame: HTMLIFrameElement | null): void {
  try {
    frame?.contentWindow?.postMessage({ type: 'matter:done' }, '*')
  } catch {
    /* ignore */
  }
}

/** 给 iframe 的 URL 补一个 step 参数（对方支持时才有效；不支持会被忽略） */
export function withStep(url: string, step: number): string {
  try {
    const parsed = new URL(url)
    parsed.searchParams.set('step', String(step))
    return parsed.toString()
  } catch {
    return url
  }
}
