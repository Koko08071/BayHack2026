import { linkedPhone } from './live'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BuildCard } from './BuildCard'
import { matchesKeyword, projects, type BuildProject } from './projects'

/**
 * 图纸：两列交错的封面列表 + 底部搜索。
 */
export function Home({ onOpen }: { onOpen: (project: BuildProject) => void }) {
  const [query, setQuery] = useState('')
  const [scrolling, setScrolling] = useState(false)

  const listRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const keyword = query.trim().toLowerCase()

  const visible = useMemo(() => {
    if (!keyword) return projects
    return projects.filter((project) => matchesKeyword(project, keyword))
  }, [keyword])

  /** 奇数项进左列、偶数项进右列；右列由 CSS 整体下错半格，形成交错排布 */
  const columns = useMemo(() => {
    const buckets: Array<Array<{ project: BuildProject; index: number }>> = [[], []]
    visible.forEach((project, index) => {
      buckets[index % 2].push({ project, index })
    })
    return buckets
  }, [visible])

  /**
   * 滚动虚化：顶部始终保持实的、清晰；只有滚到屏幕下半区、接近底边的块才逐渐虚化压暗
   */
  useEffect(() => {
    const el = listRef.current
    if (!el) return
    let raf = 0

    const paint = () => {
      raf = 0
      const cy = window.innerHeight / 2
      const half = Math.max(1, cy)
      el.querySelectorAll<HTMLElement>('[data-card]').forEach((card) => {
        const rect = card.getBoundingClientRect()
        const offset = (rect.top + rect.height / 2 - cy) / half
        const fade = Math.min(1, Math.max(0, (offset - 0.6) / 0.4))
        card.style.setProperty('--blur', (fade * 5).toFixed(2) + 'px')
        card.style.setProperty('--dim', (1 - fade * 0.48).toFixed(3))
      })
    }

    const requestPaint = () => {
      if (!raf) raf = requestAnimationFrame(paint)
    }

    const onScroll = () => {
      requestPaint()
      setScrolling(true)
      window.clearTimeout(hideTimer.current)
      hideTimer.current = window.setTimeout(() => setScrolling(false), 170)
    }

    const observer = new ResizeObserver(requestPaint)
    observer.observe(el)
    paint()
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', requestPaint)

    return () => {
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', requestPaint)
      observer.disconnect()
      if (raf) cancelAnimationFrame(raf)
      window.clearTimeout(hideTimer.current)
    }
  }, [visible.length])

  return (
    <div className="home">
      <header className="masthead">
        <h1 className="masthead__title">今天拼点什么？</h1>
        {linkedPhone && <a className="live-config" href="matter://settings">连接设置</a>}
      </header>

      <div className={'builds' + (scrolling ? ' is-scrolling' : '')} ref={listRef} aria-label="作品列表">
        {visible.length > 0 ? (
          <div className="builds__grid">
            <span className="builds__label">官方图纸：</span>
            {columns.map((column, columnIndex) => (
              <div className={'builds__col' + (columnIndex === 0 ? ' builds__col--left' : '')} key={columnIndex}>
                {column.map(({ project, index }) => (
                  <BuildCard key={project.id} project={project} index={index} onOpen={onOpen} />
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <footer className={'search' + (scrolling ? ' is-hidden' : '')}>
        <label className="search__box">
          <svg className="search__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.4" />
            <path d="m16 16 4.2 4.2" />
          </svg>
          <input
            className="search__input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索想拼的图纸"
            aria-label="搜索想拼的图纸"
            autoComplete="off"
            enterKeyHint="search"
          />
          {query ? (
            <button
              type="button"
              className="search__clear"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              ×
            </button>
          ) : null}
        </label>
      </footer>
    </div>
  )
}
