/**
 * 预制内容：路演用的稳定素材 + 网络失败时的兜底。
 *
 * 边界：这里只放「重资产」（示例记录、成套方案、对话兜底规则），
 * 用户真实产生的记录、作品、场景一律走 services/store.ts 持久化。
 */

import { sceneSentence } from '../domain/scene'
import type { CreatePlan, SceneSpec, TearRecord } from '../domain/types'

/** 预制拆解记录：键盘（PRD 核心情境）与手柄（本次展示样件） */
export const PREBUILT_RECORDS: TearRecord[] = [
  {
    id: 'rec_keyboard_demo',
    title: '我的白色机械键盘',
    purpose: '拆键帽做清洁，清洁后按原样装回',
    createdAt: Date.UTC(2026, 11, 18, 10, 20),
    updatedAt: Date.UTC(2026, 11, 18, 10, 46),
    status: 'paused',
    grid: 3,
    slots: [
      { id: 'tray_a', label: 'A 格', hint: '主键区' },
      { id: 'tray_b', label: 'B 格', hint: '功能键' },
      { id: 'tray_c', label: 'C 格', hint: '空格与修饰键' },
    ],
    cursor: 0,
    notes: '有两枚键帽本来就装反了位置：Z 和 Y 对调过。装回去时要保持这个习惯。',
    parts: [
      {
        id: 'k_esc', name: 'Esc 键帽', kind: 'brick', color: '#e9e9ee',
        origin: { x: 0.12, y: 0.31, rot: 0, zone: '左上' },
        tray: 'tray_b', removedAt: Date.UTC(2026, 11, 18, 10, 21), confirmed: true,
      },
      {
        id: 'k_q', name: 'Q 键帽', kind: 'brick', color: '#e9e9ee',
        origin: { x: 0.17, y: 0.43, rot: 0, zone: '左上' },
        tray: 'tray_a', removedAt: Date.UTC(2026, 11, 18, 10, 22), confirmed: true,
      },
      {
        id: 'k_y', name: 'Y 键帽（与 Z 对调过）', kind: 'brick', color: '#dfe7ee',
        origin: { x: 0.37, y: 0.43, rot: 0, zone: '中上' },
        tray: 'tray_a', removedAt: Date.UTC(2026, 11, 18, 10, 25), confirmed: true,
        note: '拆前 Y 在 Z 的位置，装回时按这张图放。',
      },
      {
        id: 'k_space', name: '空格键帽', kind: 'brick', color: '#f0f0f4',
        origin: { x: 0.5, y: 0.63, rot: 0, zone: '中央' },
        tray: 'tray_c', removedAt: Date.UTC(2026, 11, 18, 10, 31), confirmed: true,
      },
      {
        id: 'k_arrows', name: '方向键帽 ×4', kind: 'brick', color: '#e2e2e8',
        origin: { x: 0.75, y: 0.63, rot: 0, zone: '右下' },
        tray: 'tray_b', removedAt: Date.UTC(2026, 11, 18, 10, 36), confirmed: false, uncertain: true,
        note: '四个方向键一起取下，左右顺序还没确认。装回前要对照这张图。',
      },
    ],
    photoW: 1200,
    photoH: 800,
  },
  {
    id: 'rec_handle_demo',
    title: '手柄（赛前检查）',
    purpose: '检查两根黑轴是否到位，再原样装回',
    createdAt: Date.UTC(2026, 11, 19, 9, 10),
    updatedAt: Date.UTC(2026, 11, 19, 9, 24),
    status: 'paused',
    buildId: 'handle',
    slots: [
      { id: 'tray_a', label: 'A 格', hint: '轴与底件' },
      { id: 'tray_b', label: 'B 格', hint: '外壳' },
      { id: 'tray_c', label: 'C 格', hint: '圆盘与彩键' },
    ],
    cursor: 0,
    photoW: 1200,
    photoH: 800,
    parts: [
      {
        id: 'shell_b', name: '上壳', kind: 'shell', color: '#e4e4ea',
        origin: { x: 0.5, y: 0.46, rot: 0, zone: '中央' },
        tray: 'tray_b', removedAt: Date.UTC(2026, 11, 19, 9, 12), confirmed: true,
      },
      {
        id: 'axle_01', name: '黑轴 A', kind: 'axle', color: '#2b2b31',
        origin: { x: 0.43, y: 0.47, rot: 90, zone: '中左' },
        tray: 'tray_a', removedAt: Date.UTC(2026, 11, 19, 9, 14), confirmed: true,
      },
      {
        id: 'axle_02', name: '黑轴 B', kind: 'axle', color: '#2b2b31',
        origin: { x: 0.57, y: 0.47, rot: 90, zone: '中右' },
        tray: 'tray_a', removedAt: Date.UTC(2026, 11, 19, 9, 15), confirmed: true,
      },
      {
        id: 'dial', name: '绿面圆盘', kind: 'module', color: '#5fbf7a',
        origin: { x: 0.33, y: 0.58, rot: 0, zone: '左下' },
        tray: 'tray_c', removedAt: Date.UTC(2026, 11, 19, 9, 20), confirmed: true,
      },
      {
        id: 'buttons', name: '彩键模块', kind: 'module', color: '#e0a03c',
        origin: { x: 0.67, y: 0.58, rot: 0, zone: '右下' },
        tray: 'tray_c', removedAt: Date.UTC(2026, 11, 19, 9, 23), confirmed: false, uncertain: true,
        note: '彩键模块的朝向还需确认：四个彩键朝上。',
      },
    ],
  },
]

/* ---------------- Create：预制方案 ---------------- */

export const OWL_PLAN: CreatePlan = {
  id: 'plan_owl',
  title: '猫头鹰',
  idea: '两个白色圆件做眼睛，棕色砖叠成身体，橙色小件做喙。',
  status: 'trial',
  materials: ['两个白色圆件都要用上', '棕色散件若干'],
  unknowns: ['白色圆件背面能不能卡进眼框', '只靠身体底部能不能站稳'],
  parts: [
    { id: 'eye_l', name: '白色圆件 A（左眼）', kind: 'brick', qty: 1, color: '#f2f2f5', zone: 'A 盘' },
    { id: 'eye_r', name: '白色圆件 B（右眼）', kind: 'brick', qty: 1, color: '#f2f2f5', zone: 'A 盘' },
    { id: 'frame_l', name: '眼圈 A', kind: 'other', qty: 1, color: '#8a6a4a', zone: 'A 盘' },
    { id: 'frame_r', name: '眼圈 B', kind: 'other', qty: 1, color: '#8a6a4a', zone: 'A 盘' },
    { id: 'body', name: '身体（棕色砖堆）', kind: 'brick', qty: 1, color: '#7a5a3e', zone: '中央' },
    { id: 'beak', name: '橙色喙', kind: 'other', qty: 1, color: '#e08a3c', zone: 'B 盘' },
    { id: 'wing_l', name: '左翅', kind: 'wing', qty: 1, color: '#6a4e36', zone: 'B 盘' },
    { id: 'wing_r', name: '右翅', kind: 'wing', qty: 1, color: '#6a4e36', zone: 'B 盘' },
  ],
  steps: [
    { n: 1, title: '叠出身体', zone: 'center', from: '中央拼搭垫，棕色砖', parts: ['body'],
      action: '从下往上叠，收成上窄下宽', check: '身体直立不歪、底部稳' },
    { n: 2, title: '装眼圈', zone: 'A', from: 'A 盘，两个眼圈', parts: ['frame_l', 'frame_r'],
      action: '把眼圈卡在身体正面上方，左右对称', check: '两个眼圈高度一致' },
    { n: 3, title: '压眼睛', zone: 'A', from: 'A 盘，两个白色圆件', parts: ['eye_l', 'eye_r'],
      action: '把白色圆件按进眼圈', check: '两个白色圆件都卡住、不掉' },
    { n: 4, title: '加喙和翅膀', zone: 'B', from: 'B 盘，橙色喙与两片翅膀', parts: ['beak', 'wing_l', 'wing_r'],
      action: '喙装在两眼中下，翅膀插两侧', check: '喙朝正前方，两翅等高' },
  ],
}

export const CAR_PLAN: CreatePlan = {
  id: 'plan_car',
  title: '小车',
  idea: '两个白色圆件当轮子，底盘一压就能推着走。',
  status: 'followable',
  materials: ['两个白色圆件', '一块长条底板', '一个车壳'],
  unknowns: [],
  parts: [
    { id: 'chassis', name: '长条底板', kind: 'base', qty: 1, color: '#c8c8cf', zone: '中央' },
    { id: 'wheel_l', name: '白色圆件（左轮）', kind: 'wheel', qty: 1, color: '#f2f2f5', zone: 'A 盘' },
    { id: 'wheel_r', name: '白色圆件（右轮）', kind: 'wheel', qty: 1, color: '#f2f2f5', zone: 'A 盘' },
    { id: 'body', name: '车壳', kind: 'shell', qty: 1, color: '#d24b46', zone: 'B 盘' },
  ],
  steps: [
    { n: 1, title: '摆底板', zone: 'center', from: '中央拼搭垫，长条底板', parts: ['chassis'],
      action: '平面朝下放平', check: '两侧轴孔对齐' },
    { n: 2, title: '装两个圆件', zone: 'A', from: 'A 盘，两个白色圆件', parts: ['wheel_l', 'wheel_r'],
      action: '左右各压一个，压到底', check: '两轮同高、能自由转' },
    { n: 3, title: '扣车壳', zone: 'B', from: 'B 盘，车壳', parts: ['body'], action: '从上方扣紧', check: '车壳压实、轮子不蹭壳' },
  ],
}

export const LIGHTHOUSE_PLAN: CreatePlan = {
  id: 'plan_lighthouse',
  title: '小灯塔',
  idea: '圆件做塔顶的灯，塔身用现成的柱状件堆。',
  status: 'reference',
  materials: ['一个白色圆件', '若干柱状件'],
  unknowns: ['柱状件数量不够，塔身高度还定不下来', '灯要不要能取下来'],
  parts: [
    { id: 'base', name: '底座', kind: 'base', qty: 1, color: '#9a9aa1', zone: '中央' },
    { id: 'tower', name: '塔身柱件', kind: 'brick', qty: 4, color: '#e9e9ee', zone: 'A 盘' },
    { id: 'lamp', name: '白色圆件（灯）', kind: 'module', qty: 1, color: '#f2f2f5', zone: 'B 盘' },
  ],
  steps: [
    { n: 1, title: '立底座', zone: 'center', from: '中央拼搭垫，底座', parts: ['base'], action: '摆正', check: '底座水平' },
    { n: 2, title: '堆塔身', zone: 'A', from: 'A 盘，柱状件', parts: ['tower'], action: '一节节往上堆', check: '柱件够不够高要现场数' },
    { n: 3, title: '放灯', zone: 'B', from: 'B 盘，白色圆件', parts: ['lamp'], action: '放在塔顶', check: '灯能卡住不滚落' },
  ],
}

export const PREBUILT_PLANS: CreatePlan[] = [OWL_PLAN, CAR_PLAN, LIGHTHOUSE_PLAN]

/* ---------------- Create：场景对话兜底 ---------------- */

export interface SceneReply {
  reply: string
  patch: Record<string, unknown>
  /** 命中的规则名，便于调试 */
  rule: string
}

/**
 * 没有网络 / 模型超时时的规则兜底。
 * 每条规则都真的改画面 —— PRD 要求「换一句描述，画面必须不同」。
 */
export function fallbackSceneReply(text: string, scene: SceneSpec): SceneReply {
  const t = text.replace(/\s/g, '')
  const has = (re: RegExp) => re.test(t)

  if (has(/(不要|别|去掉|取消).*(烟花)/)) {
    return { reply: '好，烟花去掉了，只留萤火虫。', patch: { particles: { fireworks: false } }, rule: 'no-fireworks' }
  }
  if (has(/烟花/)) {
    return { reply: '加了一束烟花，在摩天轮右上方。', patch: { particles: { fireworks: true } }, rule: 'fireworks' }
  }
  if (has(/(安静|静一点|安静一点|不要太吵)/)) {
    return { reply: '把声音和光都收了一点：萤火虫少了，雾更厚。', patch: { particles: { fireflies: 8, fireworks: false }, fog: 0.55 }, rule: 'quiet' }
  }
  if (has(/(灯|光).*(暗|弱|柔和|小一点)/) || has(/(暗|弱)一点/)) {
    return { reply: '桥上的灯调暗了，摩天轮没动。', patch: { bridge: { lights: 6, warmth: 0.45 } }, rule: 'dim-lights' }
  }
  if (has(/(灯|光).*(亮|强|多一点)/) || has(/亮一点/)) {
    return { reply: '桥上的灯加亮了一档。', patch: { bridge: { lights: 18, warmth: 0.9 } }, rule: 'brighten' }
  }
  if (has(/(摩天轮).*(别动|不要动|保留|不变)/)) {
    return { reply: '摩天轮保持原样，不动它。', patch: {}, rule: 'keep-ferris' }
  }
  if (has(/(转得?快|快一点|加速)/)) {
    return { reply: '摩天轮转得快了一点。', patch: { ferris: { speed: 0.7 } }, rule: 'faster' }
  }
  if (has(/(转得?慢|慢一点|慢些)/)) {
    return { reply: '摩天轮慢下来了。', patch: { ferris: { speed: 0.15 } }, rule: 'slower' }
  }
  if (has(/(音乐|舞台|唱盘|唱片|DJ|打碟)/)) {
    return {
      reply: '那就把两个圆环变成双唱盘，中间留一条通道，灯换成冷白。',
      patch: {
        motif: 'turntable',
        accent: '#8fb8ff',
        sky: ['#080d18', '#141b2c'],
        ferris: { show: true, speed: 0.2, glow: 0.65 },
        bridge: { lights: 8, warmth: 0.5 },
      },
      rule: 'turntable',
    }
  }
  if (has(/(白天|天亮|清早|下午)/)) {
    return {
      reply: '天亮了：天空换成浅蓝，星星收起来，灯只留一点。',
      patch: { time: 'day', sky: ['#9fc6e8', '#dfeaf2'], particles: { stars: 0, fireflies: 12 }, bridge: { warmth: 0.35 } },
      rule: 'day',
    }
  }
  if (has(/(夜晚|晚上|深夜|夜)/)) {
    return {
      reply: '把时间放回夜里，星星和暖灯都亮起来。',
      patch: { time: 'night', sky: ['#0b1220', '#1c2a3a'], particles: { stars: 90 }, bridge: { lights: 12, warmth: 0.8 } },
      rule: 'night',
    }
  }
  if (has(/(暖黄|暖光|暖色|橘黄)/)) {
    return { reply: '灯换成暖黄，桥面像被笼住一层光。', patch: { warm: '#ffb86b', bridge: { warmth: 0.9 } }, rule: 'warm' }
  }
  if (has(/(湖|水|倒影|水面)/)) {
    return { reply: '加了一面水，把摩天轮倒过来。', patch: { water: { show: true, reflection: 0.7 } }, rule: 'water' }
  }
  if (has(/(萤火虫)/)) {
    return { reply: '放了一群萤火虫，慢慢飘。', patch: { particles: { fireflies: 42 } }, rule: 'fireflies' }
  }
  if (has(/(雾)/)) {
    return { reply: '雾加厚了一点，远处虚下去。', patch: { fog: 0.6 }, rule: 'fog' }
  }
  if (has(/(亭|小屋|小屋|店铺)/)) {
    return { reply: '四座小亭调亮，颜色按彩键来。', patch: { pavilions: { show: true, glow: 0.85 } }, rule: 'pavilions' }
  }
  if (has(/(桥)/)) {
    return { reply: '桥留着，灯串从头挂到尾。', patch: { bridge: { show: true, lights: 16, warmth: 0.85 } }, rule: 'bridge' }
  }
  if (has(/(游乐园|乐园|摩天轮)/)) {
    return { reply: '回到游乐园的样子：双环当摩天轮，四颗彩键当四座小亭。', patch: { motif: 'ferris' }, rule: 'ferris' }
  }
  if (has(/(换|改).*(色|颜色)/)) {
    return { reply: '把主色调换成了偏青的蓝，其余不动。', patch: { accent: '#6fd3c7', sky: ['#0a1524', '#182b3c'] }, rule: 'recolor' }
  }
  return {
    reply: `这句我还没把握。现在是${sceneSentence(scene)}。你是想改氛围（更亮 / 更暗 / 更安静），还是改结构（加一座桥、换个母题）？`,
    patch: {},
    rule: 'clarify',
  }
}
