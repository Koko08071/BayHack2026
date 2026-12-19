/**
 * 作品展示（PRD REQ-09）：把做完的东西铺满一屏。
 *
 * 有场景时交给 SceneCanvas 渲染；没有场景时用实物照片或渐变占位，
 * 并明确告诉用户「去创作里给它做一段」。
 * 页面不滚动，占满 100dvh，让画面本身就是内容。
 */

import { useEffect, useState } from 'react'
import { Empty, Spinner } from '../../app/ui'
import { goBack, navigate } from '../../app/nav'
import { getOne, STORE_EVENT } from '../../services/store'
import type { Work } from '../../domain/types'
import { SceneCanvas } from '../create/SceneCanvas'
import './archive.css'

function workLine(work: Work): string {
  const intent = work.intent?.trim()
  if (intent) return intent
  const materials = work.materials?.filter(Boolean) ?? []
  if (materials.length > 0) return `用${materials.slice(0, 3).join('、')}做的。`
  return '还没有留下说明。再创作时，把想要的样子说给小搭。'
}

function BackIcon() {
  return (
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
  )
}

export function ShowcasePage({ id }: { id: string }) {
  const [work, setWork] = useState<Work | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading')

  useEffect(() => {
    let alive = true

    const load = () => {
      getOne('works', id)
        .then((found) => {
          if (!alive) return
          setWork(found ?? null)
          setStatus(found ? 'ready' : 'missing')
        })
        .catch(() => {
          if (!alive) return
          setWork(null)
          setStatus('missing')
        })
    }

    load()
    const onChange = () => load()
    window.addEventListener(STORE_EVENT, onChange)
    return () => {
      alive = false
      window.removeEventListener(STORE_EVENT, onChange)
    }
  }, [id])

  if (!work) {
    return (
      <div className="ar-show">
        <header className="ar-show__head">
          <button
            type="button"
            className="ar-show__round"
            onClick={() => goBack('#/mine')}
            aria-label="返回"
          >
            <BackIcon />
          </button>
          <div className="ar-show__title">
            <h1>{status === 'loading' ? '打开作品' : '作品'}</h1>
            <p>{status === 'loading' ? '正在读取' : '没有找到这件作品'}</p>
          </div>
        </header>
        <div className="ar-show__center">
          {status === 'loading' ? (
            <Spinner label="正在读取" />
          ) : (
            <>
              <Empty title="没有找到这件作品" hint="它可能还没保存好，回我的页看看。" />
              <button
                type="button"
                className="ap-btn ap-btn--ghost ap-btn--md"
                onClick={() => navigate('#/mine')}
              >
                回我的
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  const scene = work.scene
  const photo = work.photo
  const letter = work.title.trim().slice(0, 1) || '作'

  return (
    <div className="ar-show">
      <div className="ar-show__stage">
        {scene ? (
          <SceneCanvas scene={scene} />
        ) : photo ? (
          <img className="ar-show__photo" src={photo} alt={work.title} />
        ) : (
          <div className="ar-show__blank" aria-hidden="true">
            <span>{letter}</span>
          </div>
        )}
        {scene ? null : <span className="ar-show__veil" aria-hidden="true" />}
      </div>

      <header className="ar-show__head">
        <button
          type="button"
          className="ar-show__round"
          onClick={() => goBack('#/mine')}
          aria-label="返回"
        >
          <BackIcon />
        </button>
        <div className="ar-show__title">
          <h1>{work.title}</h1>
          <p>{scene ? '数字场景' : '作品档案'}</p>
        </div>
        {scene ? (
          <button
            type="button"
            className="ap-btn ap-btn--ghost ap-btn--md ar-show__again"
            onClick={() => navigate(`#/scene/${id}`)}
          >
            再创作
          </button>
        ) : null}
      </header>

      <footer className="ar-show__foot">
        {scene ? null : <p className="ar-show__hint">这件作品还没有场景，去创作里给它做一段。</p>}
        <p className="ar-show__line">{workLine(work)}</p>
        <button
          type="button"
          className="ap-btn ap-btn--primary ap-btn--md ap-btn--full"
          onClick={() => navigate(`#/scene/${id}`)}
        >
          带着它再创作
        </button>
      </footer>
    </div>
  )
}
