import { useEffect, useState } from 'react'
import { connectHardware, hardwareEndpoint, type HardwareStatus } from './hardware'
import { lightsFor } from './lights'
import { live, url, useStore } from './store'

export function useHardwareLink(address: string) {
  const [status, report] = useState<HardwareStatus>('未配置')
  useEffect(() => {
    const endpoint = hardwareEndpoint(address, live ? url : '', location.protocol === 'https:')
    if (typeof endpoint === 'string') { report(endpoint); return }
    const hardware = connectHardware(endpoint, report)
    function sync(state: ReturnType<typeof useStore.getState>) {
      hardware.sync(live && state.link !== '已连接' ? null : lightsFor(state.snapshot))
    }
    const unsubscribe = useStore.subscribe((state, previous) => {
      if (state.snapshot !== previous.snapshot || state.link !== previous.link) sync(state)
    })
    sync(useStore.getState())
    return () => { unsubscribe(); hardware.stop() }
  }, [address])
  return status
}
