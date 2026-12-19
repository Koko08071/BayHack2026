import { useState } from 'react'
import { Empty, PageHead, Screen } from '../../app/ui'
import { goBack, goHome, navigate } from '../../app/nav'
import { findProject } from '../../projects'
import { kit, launchLive, linkedPhone } from '../../live'
import { getBuild } from '../../data/builds'
import { SavedButton, Glyph, projectInfo } from '../../BuildCard'
import { Orbit } from '../home/Orbit'
import '../archive/archive.css'

export function ProjectPage({ id }: { id: string }) {
  const project = findProject(id)
  const [coverFailed, setCoverFailed] = useState(false)

  if (!project) return (
    <Screen className="ar-page">
      <PageHead title="作品" onBack={() => goHome('drawings')} />
      <Empty title="没有找到这个作品" hint="回图纸里重新选一个。" />
    </Screen>
  )

  const { title, description } = projectInfo(project)
  const live = linkedPhone && kit(id)
  const intro = id === 'handle' ? '先组装摇杆，再把两根十字轴插入正壳。合上外壳后，依次装好两面的按键。'
    : id === 'plane' ? '从机身开始，按顺序拼出机翼、驾驶舱和尾翼。' : getBuild(id)?.summary
  const start = () => {
    try { window.sessionStorage.setItem('matter.evidence.' + id, 'official') } catch { /* Storage is optional. */ }
    if (!launchLive(id)) navigate('#/p/' + id + '/assemble')
  }

  return <main className="studio-detail" data-model={id}>
    <header>
      <button className="pk-back" type="button" onClick={() => goBack('#/')} aria-label="返回"><Glyph name="arrow" /></button>
      <span>{live ? '拼搭台联动' : '图纸详情'}</span>
      <SavedButton project={project} />
    </header>
    <div className="model-window">
      <Orbit plane={id === 'plane'} />
      {project.cover && !coverFailed ? <img className="model-art" src={project.cover} alt={title} onError={() => setCoverFailed(true)} /> : title}
    </div>
    <section>
      <h1>{title}</h1>
      <div className="model-data">{description?.split(' · ').map((part,i) =>
        <span key={part}><Glyph name={i ? 'steps' : 'box'} />{part}</span>)}</div>
      <p>{intro}</p>
    </section>
    <button className="model-start" onClick={start}>开始拼搭 <Glyph name="arrow" /></button>
  </main>
}
