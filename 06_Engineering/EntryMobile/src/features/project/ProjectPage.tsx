import { launchLive } from '../../live'
/**
 * 作品详情：封面、名字、两个入口——装，还是拆。
 * 封面与按钮作为一组在页面里居中；标题只留品类，不带型号。
 */

import { useState } from 'react'
import { Btn, Empty, PageHead, Screen } from '../../app/ui'
import { goHome, navigate } from '../../app/nav'
import { findProject } from '../../projects'
import '../archive/archive.css'

/** 不同作品给一点不同的底色，封面加载失败时也不至于一片死黑 */
function coverBackground(seed: string): string {
  let hue = 0
  for (let i = 0; i < seed.length; i += 1) hue = (hue * 31 + seed.charCodeAt(i)) % 360
  return (
    `radial-gradient(120% 100% at 28% 0%, hsl(${hue}, 16%, 24%) 0%, ` +
    `hsl(${(hue + 30) % 360}, 12%, 12%) 56%, #0a0a0c 100%)`
  )
}

/** 「19507D 手柄」只留「手柄」 */
function shortName(name: string): string {
  return name.replace(/^[0-9A-Za-z]{2,}\s+/, '')
}

export function ProjectPage({ id }: { id: string }) {
  const project = findProject(id)
  const [coverFailed, setCoverFailed] = useState(false)

  if (!project) {
    return (
      <Screen className="ar-page">
        <PageHead title="作品" onBack={() => goHome('drawings')} />
        <Empty title="没有找到这个作品" hint="回图纸里重新选一个。" />
      </Screen>
    )
  }

  const start = () => {
    try {
      window.sessionStorage.setItem(`matter.evidence.${id}`, 'official')
    } catch {
      /* 隐私模式下写不进去也不影响继续 */
    }
    if (!launchLive(id)) navigate(`#/p/${id}/assemble`)
  }

  return (
    <Screen className="ar-page">
      <button type="button" className="pk-back" onClick={() => history.length > 1 ? history.back() : goHome('drawings')} aria-label="返回">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </button>

      <div className="pk-wrap">
        <div className="pk-cover" style={{ backgroundImage: coverBackground(project.id) }}>
          {project.cover && !coverFailed ? (
            <img
              className="pk-cover__img"
              src={project.cover}
              alt={`${project.name}封面`}
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <span className="pk-cover__letter" aria-hidden="true">
              {project.name.slice(0, 1)}
            </span>
          )}
        </div>

        <h1 className="ar-hero__title pk-title">{shortName(project.name)}</h1>

        <div className="pk-actions">
          <Btn kind="primary" size="lg" full onClick={start}>
            开始拼搭
          </Btn>
        </div>
      </div>
    </Screen>
  )
}
