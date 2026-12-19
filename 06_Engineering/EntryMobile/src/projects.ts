export type BuildStatus = 'ready' | 'locked'

export interface BuildProject {
  /** 路由与存储用的稳定标识 */
  id: string
  /** 作品名称（入口块上不显示文字，仅用于搜索、占位页与无障碍） */
  name: string
  status: BuildStatus
  /** 搜索用的别名/关键词（可选），方便用口语词搜到 */
  aliases?: string[]
  /**
   * 真实建模页地址。
   * 留空时进入内置占位页（实时建模页接入前使用）。
   * 例如：'/display?project=house' 或 'https://host/display'。
   */
  enterUrl?: string
  /** 入口块的封面图（可选，public/ 下的路径），没有时显示空白渐变块 */
  cover?: string
  /** 占位块：还没有配作品与图片，首页显示空块但不跳转 */
  placeholder?: boolean
}

/**
 * 开发者预先导入的入口。
 * 新增作品：在数组里加一条即可（截图/图片后续由开发者补充）。
 * 顺序即展示顺序；首页按顺序轮流放进左右两列，右列整体下错半格，形成交错排布。
 */
export const projects: BuildProject[] = [
  { id: 'handle', name: '手柄', status: 'ready', aliases: ['游戏手柄','手柄', '游戏机', '控制器', '手柄控制器', 'handle', '19507D'], cover: '/covers/live-handle.png' },
  { id: 'plane', name: '黄翼飞机', status: 'ready', aliases: ['飞机', '客机', '航班', 'plane'], cover: '/covers/live-plane.png' },
  { id: 'racer', name: '赛车', status: 'ready', aliases: ['跑车', '车', 'racer'], cover: '/covers/live-racer.png' },
  { id: 'needle', name: '太空针塔', status: 'ready', aliases: ['针塔', '西雅图', 'space', 'needle'], cover: '/covers/space.png' },
  { id: 'hancock', name: '汉考克中心', status: 'ready', aliases: ['高楼', '约翰', 'hancock'], cover: '/covers/hancock.png' },
  { id: 'chrysler', name: '克莱斯勒大厦', status: 'ready', aliases: ['大厦', '纽约', 'chrysler'], cover: '/covers/chrysler.png' },
  { id: 'snowman', name: '雪人', status: 'ready', aliases: ['雪人', '冬天', '圣诞', 'snowman'], cover: '/covers/snowman.png' },
  { id: 'tractor', name: '拖拉机', status: 'ready', aliases: ['拖拉机', '农田', 'tractor'], cover: '/covers/tractor.png' },
]

export function findProject(id: string): BuildProject | undefined {
  return projects.find((project) => project.id === id)
}

/** 关键词是否命中作品名或别名（双向包含，兼容「房子怎么拼」这类长输入） */
export function matchesKeyword(project: BuildProject, keyword: string): boolean {
  if (!keyword) return true
  const words = [project.name, ...(project.aliases ?? [])]
    .map((word) => word.toLowerCase())
    .filter(Boolean)
  if (words.length === 0) return false
  return words.some((word) => word.includes(keyword) || keyword.includes(word))
}
