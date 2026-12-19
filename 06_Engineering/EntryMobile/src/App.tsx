import { AppRoot } from './app/AppRoot'

/**
 * 薄壳：真正的路由与页面都在 src/app/ 下。
 * 这样并行会话改动入口时冲突面最小。
 */
export default function App() {
  return <AppRoot />
}