import { launchLive } from '../../live'
import { useCallback, useRef, type KeyboardEvent } from 'react'
import { Home } from '../../Home'
import type { BuildProject } from '../../projects'
import { navigate } from '../../app/nav'
import type { TabKey } from '../../app/routes'
import { CreateHub } from '../create/CreateHub'
import { MineHub } from '../archive/MineHub'

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'drawings', label: '图纸', hint: '挑一个作品，跟着引导拆或装' },
  { key: 'create', label: '创作', hint: '从材料、想法或成品开始' },
  { key: 'mine', label: '我的', hint: '操作记录与作品档案' },
]

function TabIcon({ tab }: { tab: TabKey }) {
  if (tab === 'mine') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="8.3" r="3.5" />
        <path d="M5.2 19.9c0-3.4 3-5.5 6.8-5.5s6.8 2.1 6.8 5.5" />
      </svg>
    )
  }
  if (tab === 'create') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
        <circle cx="12" cy="12" r="3.2" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13.4 3.5H7.3A2.3 2.3 0 0 0 5 5.8v12.4a2.3 2.3 0 0 0 2.3 2.3h9.4a2.3 2.3 0 0 0 2.3-2.3V9l-5.6-5.5Z" />
      <path d="M13.4 3.5V9H19" />
    </svg>
  )
}

/**
 * 首页外壳：图纸 / 创作 / 我的 三页并排放在一条轨道上。
 * 切页只改 transform，页面不卸载，滚动位置与搜索词都留在原地。
 */
export function HomeShell({ tab }: { tab: TabKey }) {
  const index = TABS.findIndex((t) => t.key === tab)
  const active = index < 0 ? 0 : index
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const select = useCallback((key: TabKey, focus = false) => {
    const focused = document.activeElement
    if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) focused.blur()
    navigate(key === 'create' ? '#/create' : key === 'mine' ? '#/mine' : '#/')
    if (focus) {
      const next = TABS.findIndex((t) => t.key === key)
      window.requestAnimationFrame(() => tabRefs.current[next]?.focus({ preventScroll: true }))
    }
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const delta = event.key === 'ArrowRight' ? 1 : -1
    const next = (active + delta + TABS.length) % TABS.length
    select(TABS[next].key, true)
  }

  const openProject = (project: BuildProject) => {
    if (launchLive(project.id)) return
    if (project.enterUrl) {
      window.location.assign(project.enterUrl)
      return
    }
    navigate(`#/p/${project.id}`)
  }

  return (
    <div className="screen screen--home">
      <div className="ap-pager">
        <div className="ap-track" style={{ transform: `translate3d(-${active * 33.3333}%, 0, 0)` }}>
          <section
            className="ap-pane"
            role="tabpanel"
            id="panel-drawings"
            aria-labelledby="tab-drawings"
            aria-hidden={tab !== 'drawings'}
            inert={tab !== 'drawings'}
          >
            <Home onOpen={openProject} />
          </section>
          <section
            className="ap-pane"
            role="tabpanel"
            id="panel-create"
            aria-labelledby="tab-create"
            aria-hidden={tab !== 'create'}
            inert={tab !== 'create'}
          >
            <CreateHub />
          </section>
          <section
            className="ap-pane"
            role="tabpanel"
            id="panel-mine"
            aria-labelledby="tab-mine"
            aria-hidden={tab !== 'mine'}
            inert={tab !== 'mine'}
          >
            <MineHub />
          </section>
        </div>
      </div>

      <nav className="ap-dock" role="tablist" aria-label="切换页面" onKeyDown={onKeyDown}>
        <span
          className="ap-dock__pill"
          style={{ transform: `translate3d(${active * 100}%, 0, 0)` }}
          aria-hidden="true"
        />
        {TABS.map(({ key, label, hint }, i) => (
          <button
            key={key}
            type="button"
            id={'tab-' + key}
            ref={(el) => { tabRefs.current[i] = el }}
            role="tab"
            aria-selected={tab === key}
            aria-controls={'panel-' + key}
            aria-label={`${label}：${hint}`}
            tabIndex={tab === key ? 0 : -1}
            className="ap-dock__tab"
            onClick={() => select(key)}
          >
            <TabIcon tab={key} />
            <span className="ap-dock__label">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}