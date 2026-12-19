/**
 * 设置：台面连接、显示方式、AI 状态与关于。
 *
 * 所有配置都落 services/station.ts（localStorage）与 services/ai.ts 的运行时状态；
 * 测试连接与测试 AI 都允许失败 —— 失败时界面照常可用，不挡演示。
 */

import { useEffect, useState } from 'react'
import { Btn, Chip, PageHead, Screen } from '../../app/ui'
import { goBack } from '../../app/nav'
import { aiStatus, aiText } from '../../services/ai'
import {
  getDisplayConfig,
  getStationConfig,
  pingStation,
  setDisplayConfig,
  setStationConfig,
  type DisplayConfig,
  type StationConfig,
  type StationSource,
} from '../../services/station'
import '../archive/archive.css'

type Probe = 'idle' | 'testing' | 'ok' | 'fail'

const ROTATES: Array<{ value: DisplayConfig['rotate']; label: string }> = [
  { value: 0, label: '0°' },
  { value: 90, label: '90°' },
  { value: 180, label: '180°' },
  { value: 270, label: '270°' },
]

export function SettingPage() {
  const [station, setStation] = useState<StationConfig>(getStationConfig)
  const [probe, setProbe] = useState<Probe>('idle')

  const [display, setDisplay] = useState<DisplayConfig>(getDisplayConfig)
  const [ai, setAi] = useState(() => ({
    online: aiStatus.online,
    latency: aiStatus.lastLatency,
  }))
  const [aiReply, setAiReply] = useState('')
  const [aiBusy, setAiBusy] = useState(false)

  /* 配置变化即落盘；读出来的是同一份值，首次写回也无副作用 */
  useEffect(() => {
    setStationConfig(station)
  }, [station])

  useEffect(() => {
    setDisplayConfig(display)
  }, [display])

  const pickSource = (source: StationSource) => {
    setProbe('idle')
    setStation((prev) => ({ ...prev, source }))
  }

  const changeEndpoint = (value: string) => {
    setStation((prev) => ({ ...prev, endpoint: value }))
  }

  const testStation = async () => {
    if (probe === 'testing') return
    const url = station.endpoint.trim()
    setStation((prev) => ({ ...prev, source: 'http', endpoint: url }))
    setProbe('testing')
    const ok = await pingStation(url)
    setProbe(ok ? 'ok' : 'fail')
  }

  const probeAi = async () => {
    if (aiBusy) return
    setAiBusy(true)
    const reply = await aiText(
      [
        {
          role: 'system',
          content: '你是小搭，陪人拼搭实物的助手。回答控制在一句话内，具体、可执行。',
        },
        { role: 'user', content: '你现在能做什么？用一句话回应。' },
      ],
      '我在。就算网络不顺，也能用本地说明陪你把这一件拼完。',
      { timeoutMs: 8000 },
    )
    setAiReply(reply)
    setAi({ online: aiStatus.online, latency: aiStatus.lastLatency })
    setAiBusy(false)
  }

  const probeText =
    probe === 'testing'
      ? '正在连…'
      : probe === 'ok'
        ? '已连接'
        : probe === 'fail'
          ? '连不上'
          : station.endpoint.trim()
            ? '还没测试'
            : '先填地址'

  return (
    <Screen className="ar-page ar-settings">
      <PageHead title="设置" onBack={() => goBack('#/mine')} />

      <div className="ap-stack ap-gap-12 ar-settings__body">
        <section className="ap-card ar-set">
          <h2 className="ar-set__title">台面连接</h2>
          <div className="ap-seg ar-seg" role="radiogroup" aria-label="台面连接方式">
            <button
              type="button"
              role="radio"
              aria-checked={station.source === 'sim'}
              className="ap-seg__item"
              onClick={() => pickSource('sim')}
            >
              屏幕模拟
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={station.source === 'http'}
              className="ap-seg__item"
              onClick={() => pickSource('http')}
            >
              连接台面
            </button>
          </div>

          {station.source === 'sim' ? (
            <p className="ar-set__note">
              不接硬件也能走完：台面示意图会跟着步骤点亮对应的盘，语音和画面都在手机上。
            </p>
          ) : (
            <div className="ar-set__panel">
              <label className="ap-field">
                <span className="ap-label">台面地址</span>
                <input
                  className="ap-input"
                  type="url"
                  value={station.endpoint}
                  onChange={(event) => changeEndpoint(event.target.value)}
                  placeholder="http://192.0.2.10"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="url"
                />
              </label>
              <div className="ar-set__row">
                <Btn
                  kind="ghost"
                  size="md"
                  onClick={testStation}
                  disabled={probe === 'testing'}
                >
                  {probe === 'testing' ? '正在测试…' : '测试连接'}
                </Btn>
                <span className={`ar-set__state ar-set__state--${probe}`}>{probeText}</span>
              </div>
              {probe === 'ok' ? (
                <p className="ar-set__note ar-set__note--ok">已连接。点亮的盘会直接发给台面。</p>
              ) : null}
              {probe === 'fail' ? (
                <p className="ar-set__note ar-set__note--warn">连不上，仍可用屏幕模拟。</p>
              ) : null}
            </div>
          )}
        </section>

        <section className="ap-card ar-set">
          <h2 className="ar-set__title">显示方式</h2>
          <p className="ar-set__hint">画面朝向跟着手机摆放方式走。</p>
          <div className="ar-rot" role="radiogroup" aria-label="画面旋转角度">
            {ROTATES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={display.rotate === value}
                className="ar-rot__item"
                onClick={() => setDisplay((prev) => ({ ...prev, rotate: value }))}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={display.mirror}
            className="ar-mirror"
            onClick={() => setDisplay((prev) => ({ ...prev, mirror: !prev.mirror }))}
          >
            <span className="ar-mirror__text">
              <span className="ar-mirror__title">镜像画面</span>
              <span className="ar-mirror__hint">
                手机屏幕朝下放进罩子、从镜面看时需要打开镜像
              </span>
            </span>
            <span className={`ar-switch${display.mirror ? ' is-on' : ''}`} aria-hidden="true">
              <span />
            </span>
          </button>
        </section>

        <section className="ap-card ar-set">
          <h2 className="ar-set__title">小搭的 AI</h2>
          <div className="ar-ai__row">
            <Chip tone={ai.online ? 'green' : 'plain'}>{ai.online ? '在线' : '离线兜底'}</Chip>
            <span className="ar-ai__latency">
              {ai.latency > 0 ? `上次 ${ai.latency} ms` : '还没测过'}
            </span>
            <Btn kind="ghost" size="md" onClick={probeAi} disabled={aiBusy}>
              {aiBusy ? '测试中…' : '测一下'}
            </Btn>
          </div>
          {aiReply ? (
            <p className="ar-ai__reply">{aiReply}</p>
          ) : (
            <p className="ar-set__note">测一下会真的调用一次模型；失败也会给出本地回复。</p>
          )}
        </section>

        <section className="ap-card ar-set ar-about">
          <h2 className="ar-set__title">关于</h2>
          <div className="ar-about__rows">
            <div className="ar-about__row">
              <span>版本</span>
              <span>0.2</span>
            </div>
          </div>
          <p className="ar-about__note">
            演示模式下所有 AI 调用都有本地兜底，
            <br />
            断网也能走完主流程。
          </p>
        </section>
      </div>

      <div className="ar-tail" aria-hidden="true" />
    </Screen>
  )
}
