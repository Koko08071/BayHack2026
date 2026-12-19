import { useState } from 'react'
import { BuildCard, Glyph } from './BuildCard'
import { matchesKeyword, projects, type BuildProject } from './projects'
import { kit, linkedPhone } from './live'
import './library.css'

export function Home({ onOpen }: { onOpen: (project: BuildProject) => void }) {
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const visible = projects.filter(p => matchesKeyword(p, keyword))
  const live = visible.filter(p => kit(p.id))
  const other = visible.filter(p => !kit(p.id))
  return (
    <div className="library">
      <header className="lib-head">
        <h1><Glyph name="mark" />图纸库</h1>
        {linkedPhone && <a className="lib-connect" href="matter://settings"><Glyph name="settings" />连接设置</a>}
      </header>
      <div className="lib-search">
        <Glyph name="search" />
        <input type="search" aria-label="搜索图纸" placeholder="搜索图纸名称或型号" enterKeyHint="search"
          value={query} autoComplete="off" onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        {query && <button onClick={() => setQuery('')} aria-label="清空搜索"><Glyph name="cross" /></button>}
      </div>
      <main className="lib-scroll" key={keyword} aria-label="图纸列表">
        {live.length > 0 && <section>
          <h2>{linkedPhone ? '联动拼搭' : '精选图纸'}<span>{live.length} 款</span></h2>
          <div className="lib-featured">
            {live.map(p => <BuildCard key={p.id} project={p} layout="wide" onOpen={onOpen} />)}
          </div>
        </section>}
        {other.length > 0 && <section>
          <h2>{live.length ? '更多图纸' : '图纸'}<span>{other.length} 款</span></h2>
          <div className="lib-cards">{other.map(p => <BuildCard key={p.id} project={p} onOpen={onOpen} />)}</div>
        </section>}
        {!visible.length && <div className="lib-empty" role="status">
          <Glyph name="search" /><strong>没有找到这张图纸</strong><span>试试“手柄”或“飞机”</span>
          <button onClick={() => setQuery('')}>查看全部图纸</button>
        </div>}
      </main>
    </div>
  )
}
