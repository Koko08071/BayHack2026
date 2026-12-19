import { linkedPhone, kit } from './live'
import type { CSSProperties } from 'react'
import type { BuildProject } from './projects'

export function BuildCard({
  project,
  index,
  onOpen,
}: {
  project: BuildProject
  index: number
  onOpen: (project: BuildProject) => void
}) {
  const locked = project.status === 'locked'
  const inert = locked || Boolean(project.placeholder)

  return (
    <button
      type="button"
      data-card
      className={
        'build' +
        (locked ? ' is-locked' : '') +
        (project.placeholder ? ' is-empty' : '')
      }
      style={{ '--i': index } as CSSProperties}
      disabled={inert}
      aria-label={project.name ? (locked ? project.name + '，即将开放' : '进入' + project.name) : '待导入作品'}
      onClick={() => {
        if (!inert) onOpen(project)
      }}
    >
      {project.cover ? (
        <img className="build__cover" src={project.cover} alt={project.name} draggable={false} />
      ) : null}
      {linkedPhone && kit(project.id) && <span className="live-kit">
        {project.id === 'handle' ? '手柄 · 8 步' : '黄翼飞机 · 15 步'}
      </span>}
    </button>
  )
}
