import { useRef, useState } from 'react'
import { BuildCard, Glyph } from './BuildCard'
import { matchesKeyword, projects, type BuildProject } from './projects'
import { kit, linkedPhone } from './live'
import './library.css'

const featured = projects.filter(p => kit(p.id))
const categories: Record<string, string[]> = {
  全部: ['plane', 'racer', 'snowman', 'handle', 'tractor', 'needle', 'hancock', 'chrysler'],
  载具: ['plane', 'racer', 'tractor'],
  建筑: ['needle', 'hancock', 'chrysler'],
  趣味: ['handle', 'snowman'],
}
const catalog = [...projects].sort((a, b) => categories.全部.indexOf(a.id) - categories.全部.indexOf(b.id))

type Open = { onOpen: (project: BuildProject) => void }

function Spotlight({ onOpen, current, setCurrent }: Open & { current: number; setCurrent: (index: number) => void }) {
  const rail = useRef<HTMLDivElement>(null)
  function select(i: number) {
    const el = rail.current
    if (el) el.scrollTo({ left: el.clientWidth * i, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  return <section className="spotlight" aria-label={linkedPhone ? '拼搭台联动' : '精选图纸'} aria-roledescription="轮播">
    <div ref={rail} className="lib-featured" onScroll={e => {
      const el = e.currentTarget
      if (el.clientWidth) setCurrent(Math.round(el.scrollLeft / el.clientWidth))
    }}>
      {featured.map((p, i) => <div key={p.id} className="spot-slide" data-active={current === i}>
        <BuildCard project={p} layout="wide" onOpen={onOpen} />
      </div>)}
    </div>
    <div className="spot-pager">
      {featured.map((p, i) => <button key={p.id} aria-label={'切换到' + p.name}
        aria-pressed={i === current} onClick={() => select(i)}><span /></button>)}
    </div>
  </section>
}

export function Home({ onOpen }: Open) {
  const [current, setCurrent] = useState(0)
  const [search, showSearch] = useState(false)
  const [query, setQuery] = useState('')
  const [category, choose] = useState('全部')
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLElement>(null)
  const keyword = query.trim().toLowerCase()
  const visible = catalog.filter(p => search ? matchesKeyword(p, keyword) : category === '全部' || categories[category].includes(p.id))
  if (!search && category === '全部' && current === 1) {
    const other = visible.findIndex(p => p.id === 'handle')
    if (other > 0) [visible[0], visible[other]] = [visible[other], visible[0]]
  }
  function toggleSearch(next: boolean) {
    setCurrent(0)
    showSearch(next)
    setQuery('')
    if (!next) field.current?.blur()
    list.current?.scrollTo(0, 0)
  }
  return (
    <div className="library">
      <header className="lib-head">
        {search ? <>
          <div className="lib-search">
            <Glyph name="search" />
            <input ref={field} type="search" aria-label="搜索图纸" placeholder="搜索图纸名称或型号" enterKeyHint="search"
              value={query} autoFocus autoComplete="off" onChange={e => {setQuery(e.target.value); list.current?.scrollTo(0,0)}}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') toggleSearch(false) }} />
            {query && <button onClick={() => { setQuery(''); field.current?.focus() }} aria-label="清空搜索"><Glyph name="cross" /></button>}
          </div>
          <button className="lib-cancel" onClick={() => toggleSearch(false)}>取消</button>
        </> : <>
          <h1><img src="./icons/icon-512.png" alt="" />小搭</h1>
          <button className="lib-switch" onClick={() => toggleSearch(true)} aria-label="搜索图纸"><Glyph name="search" /></button>
          {linkedPhone && <a className="lib-switch" href="matter://settings" aria-label="连接设置"><Glyph name="settings" /></a>}
        </>}
      </header>
      <main className="lib-scroll" ref={list} aria-label="图纸列表">
        {!search && <Spotlight onOpen={onOpen} current={current} setCurrent={setCurrent} />}
        <div className="catalog-head">
          <h2>{search && keyword ? '搜索结果' : '图纸库'}</h2>
          {!search ? <nav aria-label="图纸分类">{Object.keys(categories).map(cat =>
            <button key={cat} aria-pressed={category === cat} onClick={() => choose(cat)}>{cat}</button>
          )}</nav> : <span>{visible.length} 款</span>}
        </div>
        {visible.length ? <div className="lib-cards">
          {visible.map(p => <BuildCard key={p.id} project={p} onOpen={onOpen} />)}
        </div> : <div className="lib-empty" role="status">
          <Glyph name="search" /><strong>没有找到这张图纸</strong><span>试试“手柄”或“飞机”</span>
          <button onClick={() => { choose('全部'); toggleSearch(false) }}>查看全部图纸</button>
        </div>}
      </main>
    </div>
  )
}
