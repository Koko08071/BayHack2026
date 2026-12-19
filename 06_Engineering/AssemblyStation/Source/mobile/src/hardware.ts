import { openPanel } from './httpPanel'
import { createLightSender, type LightCommand } from './lights'

export type HardwareStatus = '未配置' | '地址无效' | '地址冲突' | '连接中' | '已连接' | '重连中' | '发送中' | '回读一致' | '直连失败，建议电脑控灯'
export type Hardware = {
  sync: (command: LightCommand | null) => void
  stop: () => void
}

// A hardware URL never falls back to the assembly socket.
export function hardwareEndpoint(address: string, pc: string, secure: boolean) {
  if (!address.trim()) return '未配置'
  let url: URL
  try { url = new URL(address) } catch { return '地址无效' }
  if (!secure && url.protocol==='http:' && !url.username && !url.password && !url.hash && !url.search &&
      !url.port && ['/', '/api'].includes(url.pathname) &&
      /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(url.hostname)) return url
  if (!/^(wss?):$/.test(url.protocol) || url.username || url.password || url.hash ||
      (secure && url.protocol !== 'wss:')) return '地址无效'
  // Do not send light commands to the assembly route.
  const route = (u: URL) => u.origin.replace(/^ws/, 'http') + u.pathname.replace(/\/+$/, '')
  try {
    if (pc && route(new URL(pc)) === route(url)) return '地址冲突'
  } catch { /* An invalid PC setting should not prevent standalone hardware tests. */ }
  return url
}

export function connectHardware(endpoint: URL, report: (status: HardwareStatus) => void): Hardware {
  if(endpoint.protocol==='http:')return openPanel(endpoint, report)
  return openSocket(endpoint.href, report)
}

const delay = (attempt: number) => Math.min(8000, 500 * 2 ** attempt)

function openSocket(url: string, report: (status: HardwareStatus) => void): Hardware {
  let stopped = false, retry = 0
  let socket: WebSocket, timer: number
  let current: LightCommand | null = null
  let send: ReturnType<typeof createLightSender> | undefined
  function start() {
    report('连接中')
    try { socket = new WebSocket(url) } catch { report('地址无效'); return }
    timer = window.setTimeout(() => socket.close(), 8000)
    socket.onopen = () => {
      if (stopped) return
      clearTimeout(timer)
      retry = 0
      report('已连接')
      send = createLightSender(socket)
      if (current) send(current)
    }
    socket.onclose = () => {
      clearTimeout(timer)
      send = undefined
      if (stopped) return
      report('重连中')
      timer = window.setTimeout(start, delay(retry++))
    }
  }
  start()
  return {
    sync(command) {
      if (stopped) return
      current = command
      if (command) send?.(command)
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      socket?.close()
    }
  }
}
