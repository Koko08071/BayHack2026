/**
 * 模型清单：队友把 .glb 放进 public/models/，前端按 manifest 自动认出来。
 *
 * manifest.json 可以手写，也可以由 `npm run drop` 的上传页自动生成：
 * {
 *   "models": [
 *     { "id": "handle", "name": "19507D 手柄", "glb": "/models/19507D.glb",
 *       "cover": "/covers/handle.png",
 *       "steps": [{ "n": 1, "title": "装入双轴", "parts": ["axle_01", "axle_02"] }] }
 *   ]
 * }
 */

export interface ModelStep {
  n: number
  title: string
  /** 这一步涉及的零件（= glb 里的 mesh 名） */
  parts: string[]
  from?: string
  action?: string
  check?: string
}

export interface ModelEntry {
  id: string
  name: string
  /** public 下的绝对路径，例如 /models/19507D.glb */
  glb: string
  cover?: string
  steps: ModelStep[]
  /** 文件是否真的存在（loadModel 会探测；不存在时不尝试加载，直接给上传指引） */
  available?: boolean
}

/** 没有 manifest 时的兜底：与后端 session.py 的 4 步一致，mesh 名沿用零件 id */
export const DEFAULT_MODEL: ModelEntry = {
  id: 'handle',
  name: '手柄',
  glb: '/models/19507D.glb',
  cover: '/covers/handle.png',
  steps: [
    { n: 1, title: '装入双轴', parts: ['axle_01', 'axle_02'], from: '01 区，两根黑色连接轴', action: '分别插入中间的两个孔', check: '两个孔各有一根轴，合盖前看清楚' },
    { n: 2, title: '合上外壳', parts: ['shell_b'], from: '02 区，另一片外壳', action: '对准双轴，合上两片外壳', check: '朝向一致，外壳合拢' },
    { n: 3, title: '安装底件', parts: ['base_01', 'base_02'], from: '03 区，两个底部圆件', action: '在两端各装一个底件', check: '两端都装好，再翻面' },
    { n: 4, title: '翻面装配', parts: ['dial', 'buttons'], from: '04 区，圆盘和彩键模块', action: '翻到正面，按图分别装到对应一端', check: '两件齐全，位置与成品图一致' },
  ],
}

interface ManifestShape {
  models?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizeStep(input: unknown, index: number): ModelStep {
  const row = isRecord(input) ? input : {}
  const parts = Array.isArray(row.parts)
    ? row.parts.filter((item): item is string => typeof item === 'string')
    : []
  return {
    n: typeof row.n === 'number' ? row.n : index + 1,
    title: typeof row.title === 'string' && row.title ? row.title : `第 ${index + 1} 步`,
    parts,
    from: typeof row.from === 'string' ? row.from : undefined,
    action: typeof row.action === 'string' ? row.action : undefined,
    check: typeof row.check === 'string' ? row.check : undefined,
  }
}

function normalizeModel(input: unknown): ModelEntry | null {
  if (!isRecord(input)) return null
  const glb = typeof input.glb === 'string' ? input.glb : ''
  if (!glb) return null
  const steps = Array.isArray(input.steps) ? input.steps.map(normalizeStep) : []
  return {
    id: typeof input.id === 'string' && input.id ? input.id : glb.replace(/^.*\//, '').replace(/\.glb$/i, ''),
    name: typeof input.name === 'string' && input.name ? input.name : '未命名模型',
    glb,
    cover: typeof input.cover === 'string' ? input.cover : undefined,
    steps: steps.length ? steps : DEFAULT_MODEL.steps,
  }
}

export async function loadModels(): Promise<ModelEntry[]> {
  try {
    const res = await fetch('/models/manifest.json', { cache: 'no-store' })
    if (!res.ok) return []
    const json = (await res.json()) as ManifestShape
    const list = Array.isArray(json.models) ? json.models : []
    return list.map(normalizeModel).filter((item): item is ModelEntry => Boolean(item))
  } catch {
    return []
  }
}

/**
 * 取某个作品要用的模型：
 * 1) manifest 里 id 相同的；
 * 2) 只有默认作品（handle）在 manifest 为空时退回内置 19507D；
 * 3) 其他作品没有模型时返回不可用占位，避免所有卡片都显示手柄模型。
 */
export async function loadModel(projectId: string): Promise<ModelEntry> {
  const list = await loadModels()
  const exact = list.find((item) => item.id === projectId)
  const fallback = projectId === DEFAULT_MODEL.id ? DEFAULT_MODEL : null
  const picked = exact ?? fallback
  if (!picked) {
    return { ...DEFAULT_MODEL, id: projectId, glb: '', available: false }
  }
  return { ...picked, available: await probeModel(picked.glb) }
}

/** 探测 glb 是否真的存在：Vite / 静态服务器对不存在的路径会回 index.html，必须排除 */
async function probeModel(url: string): Promise<boolean> {
  if (!url) return false
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    if (!res.ok) return false
    const type = (res.headers.get('content-type') ?? '').toLowerCase()
    return !type.includes('text/html')
  } catch {
    return false
  }
}
