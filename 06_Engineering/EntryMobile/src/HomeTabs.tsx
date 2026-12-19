import { useCallback, useRef, useState, type KeyboardEvent } from 'react'
import { Home } from './Home'
import { Mine } from './Mine'
import type { BuildProject } from './projects'

type TabKey = 'drawings' | 'mine'

/** 底部悬浮条的两个板块：图纸（首页）/ 我的（新页，内容待接入） */
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'drawings', label: '图纸' },
  { key: 'mine', label: '我的' },
]

function TabIcon({ tab }: { tab: TabKey }) {
  return tab === 'mine' ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8.3" r="3.5" />
      <path d="M5.2 19.9c0-3.4 3-5.5 6.8-5.5s6.8 2.1 6.8 5.5" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13.4 3.5H7.3A2.3 2.3 0 0 0 5 5.8v12.4a2.3 2.3 0 0 0 2.3 2.3h9.4a2.3 2.3 0 0 0 2.3-2.3V9l-5.6-5.5Z" />
      <path d="M13.4 3.5V9H19" />
    </svg>
  )
}

/**
 * 首页外壳：图纸页与我的页并排放在一条水平轨道上，
 * 点底部悬浮条切换时整体左右平移；我的页内容待接入。
 */
export function HomeTabs({ onOpen }: { onOpen: (project: BuildProject) => void }) {
  const [tab, setTab] = useState<TabKey>('drawings')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const index = tab === 'mine' ? 1 : 0

  const select = useCallback((key: TabKey, focus = false) => {
    // 搜索框还聚焦时切页，先收掉软键盘，避免它遮住刚滑进来的页面
    const active = document.activeElement
    if (active instanceof HTMLInputElement) active.blur()
    setTab(key)
    if (focus) {
      const next = key === 'mine' ? 1 : 0
      window.requestAnimationFrame(() => tabRefs.current[next]?.focus({ preventScroll: true }))
    }
  }, [])

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    select(tab === 'drawings' ? 'mine' : 'drawings', true)
  }

  return (
    <div className="screen screen--home">
      <div className="pager">
        <div className="pager__track" style={{ transform: `translate3d(-${index * 50}%, 0, 0)` }}>
          <section
            id="panel-drawings"
            className="pager__page"
            role="tabpanel"
            aria-labelledby="tab-drawings"
            aria-hidden={tab !== 'drawings'}
            inert={tab !== 'drawings'}
          >
            <Home onOpen={onOpen} />
          </section>
          <section
            id="panel-mine"
            className="pager__page"
            role="tabpanel"
            aria-labelledby="tab-mine"
            aria-hidden={tab !== 'mine'}
            inert={tab !== 'mine'}
          >
            <Mine />
          </section>
        </div>
      </div>

      <nav className="dock" role="tablist" aria-label="切换页面" onKeyDown={handleKeyDown}>
        <span className="dock__pill" style={{ transform: index ? 'translateX(100%)' : 'none' }} aria-hidden="true" />
        {TABS.map(({ key, label }, i) => (
          <button
            key={key}
            type="button"
            id={'tab-' + key}
            ref={(el) => { tabRefs.current[i] = el }}
            role="tab"
            aria-selected={tab === key}
            aria-controls={'panel-' + key}
            tabIndex={tab === key ? 0 : -1}
            className="dock__tab"
            onClick={() => select(key)}
          >
            <TabIcon tab={key} />
            <span className="dock__label">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
