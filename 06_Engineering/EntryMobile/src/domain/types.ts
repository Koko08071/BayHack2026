/** 产品数据模型：Guide（拆 / 装）、Create（创作）、记录与作品档案 */

export type Mode = 'assemble' | 'teardown' | 'create'

/**
 * 台面取件区。与硬件一致：四个可取下浅盘 A/B/C/D + 中央哑光拼搭垫。
 * 软件点亮的盘，就是硬件上那一片灯。
 */
export type Zone = 'A' | 'B' | 'C' | 'D' | 'center'

export type PartKind =
  | 'shell'
  | 'axle'
  | 'base'
  | 'module'
  | 'brick'
  | 'wheel'
  | 'wing'
  | 'other'

/** 一件装配单元（说明书 / 记录里的最小单位） */
export interface PartDef {
  id: string
  name: string
  kind: PartKind
  qty: number
  /** 展示色，十六进制；不填用中性灰 */
  color?: string
  /** 取材分区，例如「01 区」 */
  zone?: string
  note?: string
}

/** 说明书里的一步 */
export interface StepDef {
  n: number
  title: string
  /** 从哪里拿、拿什么 */
  from: string
  /** 要亮起的取件盘（对应硬件四段灯带） */
  zone: Zone
  /** 这一步涉及的零件 id */
  parts: string[]
  /** 在中央怎么做 */
  action: string
  /** 下一步前要核对什么 */
  check: string
  /** 3D 台面动画名（仅手柄有） */
  animation?: string
}

/** 一个作品的装配定义（预制数据 / 生成数据都用这个形状） */
export interface BuildDef {
  /** 与 projects.ts 的 id 对应 */
  id: string
  summary: string
  /** 依据来源标签，例如「官方说明书 · 4 步」 */
  sourceLabel: string
  /** 官方 / 拆解记录 / 网络资料 / 试拼 */
  evidence: 'official' | 'recorded' | 'found' | 'trial'
  parts: PartDef[]
  steps: StepDef[]
  /** 有 3D 台面时给 display.html 的模型 id */
  stageModel?: string
}

/* ---------------- Guide：拆解记录 ---------------- */

export interface TearOrigin {
  /** 初始参考照片上的归一化坐标 0–1 */
  x: number
  y: number
  /** 朝向（度） */
  rot: number
  /** 照片上的大致区域，给没看过过程的人用 */
  zone?: string
}

export interface TearPart {
  id: string
  name: string
  kind: PartKind
  color?: string
  /** 拆前原位；没有照片时用示意坐标 */
  origin: TearOrigin
  /** 现在放在哪个收纳格 */
  tray: string
  removedAt: number
  /** 用户已核对过的记录 */
  confirmed: boolean
  /** 对应关系说不清，交接时要单独标出 */
  uncertain?: boolean
  note?: string
}

export interface TearSlot {
  id: string
  label: string
  hint?: string
}

export interface TearRecord {
  id: string
  title: string
  /** 关联的作品（可选）；自定义实物没有 */
  buildId?: string
  purpose: string
  createdAt: number
  updatedAt: number
  status: 'recording' | 'paused' | 'reassembling' | 'done'
  /** 初始参考照片（dataURL） */
  photo?: string
  photoW?: number
  photoH?: number
  /** 拍摄时叠加的参考网格：3 或 4 等分 */
  grid?: number
  slots: TearSlot[]
  parts: TearPart[]
  /** 复装已核对到第几件 */
  cursor: number
  notes?: string
}

/* ---------------- Create：方案与场景 ---------------- */

export type PlanStatus = 'reference' | 'trial' | 'followable'

export interface CreatePlan {
  id: string
  title: string
  idea: string
  status: PlanStatus
  /** 满足的条件 */
  materials: string[]
  /** 还要试 / 缺什么 */
  unknowns: string[]
  parts: PartDef[]
  steps: StepDef[]
}

export interface SceneSpec {
  title: string
  time: 'night' | 'day'
  /** 场景母题：摩天轮（游乐园）/ 双唱盘（音乐舞台） */
  motif: 'ferris' | 'turntable'
  /** 天空底色：上 / 下 */
  sky: [string, string]
  /** 暖光色（灯串、窗） */
  warm: string
  /** 点缀色（摩天轮灯、亭顶） */
  accent: string
  ferris: {
    show: boolean
    speed: number
    glow: number
    cabins: number
  }
  pavilions: {
    show: boolean
    colors: string[]
    glow: number
  }
  bridge: {
    show: boolean
    lights: number
    warmth: number
  }
  water: {
    show: boolean
    reflection: number
  }
  particles: {
    fireflies: number
    stars: number
    fireworks: boolean
  }
  fog: number
  /** 用户说过的要求，按时间累积 */
  notes: string[]
}

export interface Work {
  id: string
  title: string
  buildId?: string
  createdAt: number
  updatedAt: number
  /** 实物照片（dataURL） */
  photo?: string
  materials?: string[]
  intent?: string
  scene?: SceneSpec
  /** 来自哪次拆解 / 复装记录 */
  recordId?: string
}

/* ---------------- Guide：进行中的任务 ---------------- */

export interface AssembleTask {
  id: string
  buildId: string
  evidence: BuildDef['evidence']
  startedAt: number
  updatedAt: number
  /** 已确认的步数 */
  done: number
  partsReady: boolean
  status: 'active' | 'done'
}

/** 拆解记录页 / 交接视图的派生态 */
export interface TearSummary {
  total: number
  removed: number
  uncertain: number
  next?: TearPart
  remaining: TearPart[]
}
