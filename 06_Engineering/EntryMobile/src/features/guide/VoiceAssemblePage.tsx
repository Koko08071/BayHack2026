/**
 * 拼搭页 · 黑屏语音引导（现场演示用）
 *
 * 需求（2026-12-20）：
 *   进入这个层级后页面全黑，只靠声音和用户对话：
 *     ① 「请把手机放进装置，屏幕朝下，放完请回答我放好了」
 *     ② 听到「我放好了」→「请把需要的积木随机摆放在积木槽，放完请回答我放好了」
 *     ③ 听到「我放好了」→ 就位，等模型渲染（渲染由外部接入，这里只派发事件）
 *
 * 交接：
 *   - 画面渲染、拼装状态判定由模型侧负责，本文件不碰。
 *   - 「就位」后派发 window 事件 `matter:ready-for-model`，detail 为 { buildId }。
 *   - 拼完后的祝福语 → 语音描述 → 生视频流程尚未接线，见 docs/HANDOFF-model-render.md。
 *
 * 注意：安卓浏览器只在安全上下文（https 或 localhost）里给麦克风权限，
 *       手机连电脑的 http://192.168.x.x 拿不到录音，必须走 https。
 */

import { useCallback, useRef, useState } from 'react'
import { aiRecordUntilSilence } from '../../ai'
import { aiSpeak, aiTranscribe } from '../../services/ai'
import './voice.css'

type Stage = 'idle' | 'speaking' | 'listening' | 'ready' | 'error'

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/** 播报一句，等它真正说完再返回；平台 TTS 被限流时走浏览器自带语音，按字数估时长 */
async function say(text: string): Promise<void> {
  let url: string | null = null
  try {
    url = await aiSpeak(text)
  } catch {
    url = null
  }
  if (url) {
    await new Promise<void>((resolve) => {
      const audio = new Audio(url as string)
      const finish = () => {
        URL.revokeObjectURL(url as string)
        resolve()
      }
      audio.onended = finish
      audio.onerror = finish
      audio.play().catch(finish)
      // 兜底：个别机型 onended 不触发，按字数估一个上限
      window.setTimeout(finish, Math.max(4000, text.length * 420))
    })
    return
  }
  await sleep(Math.max(2600, text.length * 240))
}

/** 判定用户这句话是不是「放好了」 */
function isDone(text: string): boolean {
  return /放好|放完|摆好|好了|装好|放进去|完成|ok|okay/i.test(text)
}

export function VoiceAssemblePage({ buildId }: { buildId: string }) {
  const [stage, setStage] = useState<Stage>('idle')
  const [lastHeard, setLastHeard] = useState('')
  const running = useRef(false)

  /** 问一句并听回答；最多追问 6 次，始终听不到就往下走 */
  const turn = useCallback(async (question: string, retry: string): Promise<void> => {
    for (let i = 0; i < 6; i += 1) {
      setStage('speaking')
      await say(i === 0 ? question : retry)
      setStage('listening')
      await sleep(300)
      let heard = ''
      try {
        const blob = await aiRecordUntilSilence({ silenceMs: 1200, maxMs: 9000 })
        heard = await aiTranscribe(blob, 24000)
      } catch {
        heard = ''
      }
      setLastHeard(heard)
      if (isDone(heard)) return
    }
  }, [])

  const start = useCallback(async () => {
    if (running.current) return
    running.current = true
    try {
      // 先把麦克风权限拿下来，避免第一句播完才弹权限框打断节奏
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach((track) => track.stop())
      } catch {
        setStage('error')
        return
      }

      await turn(
        '请把手机放进装置，屏幕朝下，放完请回答我放好了',
        '我没听清，手机放好了吗？放好了就回答我放好了',
      )
      await turn(
        '请把需要的积木随机摆放在积木槽，放完请回答我放好了',
        '积木都摆进槽里了吗？摆好请回答我放好了',
      )

      setStage('ready')
      window.dispatchEvent(new CustomEvent('matter:ready-for-model', { detail: { buildId } }))
    } catch {
      setStage('error')
    } finally {
      running.current = false
    }
  }, [buildId, turn])

  return (
    <div className="vo" onClick={() => void start()} role="button" tabIndex={0} aria-label="开始语音引导">
      {stage === 'idle' ? <p className="vo__hint">轻触开始</p> : null}
      {stage === 'error' ? <p className="vo__hint vo__hint--error">麦克风没打开 · 轻触重试</p> : null}
      {stage === 'listening' ? <span className="vo__dot" aria-hidden="true" /> : null}
      {stage === 'ready' ? <span className="vo__dot vo__dot--done" aria-hidden="true" /> : null}
      {/* 调试用，不显示；保留最后一句识别结果方便现场排查 */}
      <span className="vo__sr" aria-live="polite">{lastHeard}</span>
    </div>
  )
}
