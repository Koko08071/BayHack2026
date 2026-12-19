import type { BuildProject } from './projects'
import { getBuild } from './data/builds'
import { kit, linkedPhone } from './live'
import { useLibrary, toggleSave, rememberProject } from './library'

import { Orbit } from './features/home/Orbit'

const icons = {
  signal: 'M4.2 4a11 11 0 0 0 0 16m15.6-16a11 11 0 0 1 0 16M7.3 7a7 7 0 0 0 0 10m9.4-10a7 7 0 0 1 0 10M14.3 12a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0',
  box: 'm12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5M12 12v10',
  steps: 'M3 19h6v-6h6V7h6M3 13h1M3 7h1M9 7h1',
  mark: 'M3 7 12 2l9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  search: 'M17 10.5A6.5 6.5 0 1 1 4 10.5a6.5 6.5 0 0 1 13 0ZM15.5 15.5 21 21',
  cross: 'm6 6 12 12M18 6 6 18',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  bookmark: 'M5.5 5A2 2 0 0 1 7.5 3h9a2 2 0 0 1 2 2v16L12 17l-6.5 4Z',
  grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z',
  list: 'M3 5h4v4H3ZM3 15h4v4H3ZM11 7h10M11 17h10',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  next: 'm9 6 6 6-6 6',
  link: 'M9 15 15 9M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2',
}
export function Glyph({ name }: { name: keyof typeof icons }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icons[name]} /></svg>
}

type Props = {
  project: BuildProject
  onOpen: (project: BuildProject) => void
  layout?: 'wide' | 'grid' | 'row'
}
export function projectInfo(p: BuildProject) {
  const title = p.id === 'handle' ? '游戏手柄' : p.name
  const description = p.id === 'handle' ? '9 件 · 8 步' : p.id === 'plane' ? '15 件 · 15 步'
    : getBuild(p.id)?.sourceLabel.split(' · ').slice(1).reverse().join(' · ')
  return { title, description }
}

export function SavedButton({ project }: { project: BuildProject }) {
  const saved = useLibrary().saved.includes(project.id)
  return <button type="button" className="lib-fav" aria-label={(saved ? '取消收藏' : '收藏') + projectInfo(project).title}
    aria-pressed={saved} onClick={() => toggleSave(project.id)}><Glyph name="bookmark" /></button>
}

export function BuildCard({ project: p, onOpen, layout = 'grid' }: Props) {
  const { title, description } = projectInfo(p)
  const active = !!kit(p.id)
  const wide = layout === 'wide'
  return (
    <article className={'lib-card lib-' + layout} data-model={p.id}>
      <button type="button" className="lib-open" aria-label={'打开' + title} disabled={p.status === 'locked' || !!p.placeholder}
        onClick={() => { rememberProject(p.id); onOpen(p) }}>
        {wide && <span className="spot-label"><Glyph name="signal" />{linkedPhone ? '拼搭台联动' : '精选图纸'}</span>}
        <span className="lib-art">
          {wide && <Orbit plane={p.id === 'plane'} />}
          <img src={p.cover} draggable={false} alt="" loading={active ? 'eager' : 'lazy'} />
        </span>
        <span className="lib-copy">
          <strong>{title}</strong>
          <span className="lib-meta">{wide ? description?.split(' · ').map((part, i) =>
            <span key={part}><Glyph name={i ? 'steps' : 'box'} />{part}</span>) : description}</span>
        </span>
        {wide && <span className="lib-action">{linkedPhone ? '开始拼搭' : '查看图纸'}<Glyph name="arrow" /></span>}
        {layout === 'row' && <span className="lib-chevron"><Glyph name="next" /></span>}
      </button>
      <SavedButton project={p} />
    </article>
  )
}
