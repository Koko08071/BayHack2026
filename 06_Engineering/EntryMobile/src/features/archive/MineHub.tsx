/**
 * 「我的」：收着的图纸，两列交错，点开就是这件的详情。
 */

import { useMemo } from 'react'
import { BuildCard } from '../../BuildCard'
import { navigate } from '../../app/nav'
import { projects, type BuildProject } from '../../projects'
import './archive.css'

/** 演示用的「我的图纸」：封面是另外生成的建模图，点开仍回到对应作品的详情 */
const MINE: Array<{ id: string; cover: string }> = [
  { id: 'handle', cover: '/mine/handle.png' },
  { id: 'plane', cover: '/mine/plane.png' },
  { id: 'snowman', cover: '/mine/snowman.png' },
]

export function MineHub() {
  const mine = useMemo<BuildProject[]>(
    () =>
      MINE.flatMap(({ id, cover }) => {
        const project = projects.find((item) => item.id === id)
        return project ? [{ ...project, cover }] : []
      }),
    [],
  )

  /** 奇数项进左列、偶数项进右列，与首页同一套交错排布 */
  const columns = useMemo(() => {
    const buckets: Array<Array<{ project: BuildProject; index: number }>> = [[], []]
    mine.forEach((project, index) => {
      buckets[index % 2].push({ project, index })
    })
    return buckets
  }, [mine])

  return (
    <div className="home mine">
      <header className="masthead">
        <h1 className="masthead__title">我的图纸</h1>
        <p className="mine__sub">自行上传的图纸都在这</p>
      </header>

      <div className="builds" aria-label="我的图纸">
        <div className="builds__grid">
          {columns.map((column, columnIndex) => (
            <div className={'builds__col' + (columnIndex === 0 ? ' builds__col--left' : '')} key={columnIndex}>
              {column.map(({ project, index }) => (
                <BuildCard
                  key={project.id}
                  project={project}
                  index={index}
                  onOpen={(next) => navigate(`#/p/${next.id}`)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
