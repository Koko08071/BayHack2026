import { useState } from 'react'
import { BuildCard, Glyph } from '../../BuildCard'
import { navigate } from '../../app/nav'
import { projects } from '../../projects'
import { useLibrary } from '../../library'
import './archive.css'

export function MineHub() {
  const [mode, setMode] = useState<'saved' | 'recent'>('saved')
  const [list, setList] = useState(true)
  const library = useLibrary()
  const items = library[mode].flatMap(id => projects.filter(p => p.id === id))
  const saved = mode === 'saved'
  return (
    <div className="library library-mine">
      <header className="lib-head">
        <h1>我的图纸</h1>
        <button className="lib-switch" aria-label={list ? '切换网格' : '切换列表'} onClick={() => setList(!list)}>
          <Glyph name={list ? 'grid' : 'list'} />
        </button>
      </header>
      <div className="lib-filter">
        <button aria-pressed={saved} onClick={() => setMode('saved')}>已收藏 <span>{library.saved.length}</span></button>
        <button aria-pressed={!saved} onClick={() => setMode('recent')}>最近打开 <span>{library.recent.length}</span></button>
      </div>
      <main className="lib-scroll" key={mode} aria-label={saved ? '已收藏的图纸' : '最近打开的图纸'}>
        {items.length ? <div className={list ? 'lib-rows' : 'lib-cards'}>
          {items.map(p => <BuildCard key={p.id} project={p} layout={list ? 'row' : 'grid'}
            onOpen={next => navigate('#/p/' + next.id)} />)}
        </div> : <div className="lib-empty" role="status">
          <Glyph name={saved ? 'bookmark' : 'clock'} />
          <strong>{saved ? '还没有收藏图纸' : '还没有打开过图纸'}</strong>
          <span>{saved ? '轻触图纸上的书签即可收藏' : '打开过的图纸会出现在这里'}</span>
        </div>}
        <button className="lib-browse" onClick={() => navigate('#/')}><Glyph name="mark" />浏览图纸库<Glyph name="arrow" /></button>
      </main>
    </div>
  )
}
