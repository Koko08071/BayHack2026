import { useEffect, useMemo, useState } from 'react'
import { parseRoute, type Route } from './routes'
import { HomeShell } from '../features/home/HomeShell'
import { ProjectPage } from '../features/project/ProjectPage'
import { VoiceAssemblePage } from '../features/guide/VoiceAssemblePage'
import { TeardownPage } from '../features/teardown/TeardownPage'
import { RecordPage } from '../features/teardown/RecordPage'
import { ReassemblePage } from '../features/teardown/ReassemblePage'
import { CreateRunPage } from '../features/create/CreateRunPage'
import { ScenePage } from '../features/create/ScenePage'
import { ShowcasePage } from '../features/archive/ShowcasePage'
import { SettingPage } from '../features/setting/SettingPage'
import { ensureSeeded } from '../services/seed'
import './app.css'

/**
 * 应用根：解析 hash 路由，把页面挂到同一个壳里。
 * 页面进入用一次淡入，不做退场动画，保证低端机也跟手。
 */
export function AppRoot() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))

  useEffect(() => {
    void ensureSeeded()
  }, [])

  useEffect(() => {
    const sync = () => {
      setRoute(parseRoute(window.location.hash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const body = useMemo(() => renderRoute(route), [route])

  return (
    <div className="shell">
      <svg width="0" height="0" style={{ position:'absolute' }} aria-hidden>
        <defs><filter id="cover-matte" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="1.14 0 0 0 0  0 1.14 0 0 0  0 0 1.14 0 0  9 9 9 0 0" />
        </filter></defs>
      </svg>
      <div className="ap-page" key={routeKey(route)}>
        {body}
      </div>
    </div>
  )
}

function routeKey(route: Route): string {
  switch (route.name) {
    case 'home':
      return 'home'
    case 'project':
      return 'p:' + route.id
    case 'assemble':
      return 'a:' + route.id
    case 'teardown':
      return 't:' + route.id
    case 'record':
      return 'r:' + route.id
    case 'reassemble':
      return 'ra:' + route.id
    case 'create-run':
      return 'cr:' + route.planId
    case 'scene':
      return 's:' + route.id
    case 'showcase':
      return 'w:' + route.id
    case 'setting':
      return 'setting'
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case 'home':
      return <HomeShell tab={route.tab} />
    case 'project':
      return <ProjectPage id={route.id} />
    case 'assemble':
  return <VoiceAssemblePage buildId={route.id} />
    case 'teardown':
      return <TeardownPage buildId={route.id} />
    case 'record':
      return <RecordPage id={route.id} />
    case 'reassemble':
      return <ReassemblePage id={route.id} />
    case 'create-run':
      return <CreateRunPage planId={route.planId} />
    case 'scene':
      return <ScenePage id={route.id} />
    case 'showcase':
      return <ShowcasePage id={route.id} />
    case 'setting':
      return <SettingPage />
  }
}
