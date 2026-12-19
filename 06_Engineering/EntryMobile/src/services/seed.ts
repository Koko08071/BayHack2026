/**
 * 演示数据：首次启动时把预置的拆解记录写进 store。
 *
 * 单独放在服务层，页面不必为了「一打开就有记录」而承担写入逻辑。
 */

import { PREBUILT_RECORDS } from '../data/prebuilt'
import { listRecords, saveRecord } from './store'

const SEED_KEY = 'matter.seeded'

/**
 * 同步占位：StrictMode 会把 effect 跑两遍，
 * 必须先写标记再开始异步写入，否则示例记录会被写两次。
 */
function claimSeed(): boolean {
  try {
    if (window.localStorage.getItem(SEED_KEY)) return false
    window.localStorage.setItem(SEED_KEY, '1')
    return true
  } catch {
    return false
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!claimSeed()) return
  try {
    const existing = await listRecords()
    if (existing.length > 0) return
    for (const record of PREBUILT_RECORDS) {
      await saveRecord({ ...record })
    }
  } catch {
    /* 存储不可用时保持空状态，不影响页面本身 */
  }
}