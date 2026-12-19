/** 作品的装配定义（预制说明书数据）——演示与离线都可用的稳定依据 */

import type { BuildDef, PartDef, StepDef, Zone } from '../domain/types'

const part = (
  id: string,
  name: string,
  kind: PartDef['kind'],
  qty: number,
  color?: string,
  zone?: string,
): PartDef => ({ id, name, kind, qty, color, zone })

const step = (
  n: number,
  title: string,
  zone: Zone,
  from: string,
  parts: string[],
  action: string,
  check: string,
  animation?: string,
): StepDef => ({ n, title, zone, from, parts, action, check, animation })

/** 19507D 手柄：与后端 session.py 的 4 步协议一致；四步分别对应台面的 A/B/C/D 盘 */
const handle: BuildDef = {
  id: 'handle',
  summary: '八个装配单元，四个步骤。首片外壳放中央，其余七件分在 A/B/C/D 四个盘里。',
  sourceLabel: '官方装配说明 · 4 步 · 8 件',
  evidence: 'official',
  stageModel: '19507D',
  parts: [
    part('shell_a', '下壳', 'shell', 1, '#cfcfd6', '中央'),
    part('shell_b', '上壳', 'shell', 1, '#e4e4ea', 'B 盘'),
    part('axle_01', '黑连接轴 A', 'axle', 1, '#2b2b31', 'A 盘'),
    part('axle_02', '黑连接轴 B', 'axle', 1, '#2b2b31', 'A 盘'),
    part('base_01', '底部圆件 A', 'base', 1, '#b9b9c2', 'C 盘'),
    part('base_02', '底部圆件 B', 'base', 1, '#b9b9c2', 'C 盘'),
    part('dial', '绿面圆盘', 'module', 1, '#5fbf7a', 'D 盘'),
    part('buttons', '彩键模块', 'module', 1, '#e0a03c', 'D 盘'),
  ],
  steps: [
    step(1, '装入双轴', 'A', 'A 盘，两根黑色连接轴', ['axle_01', 'axle_02'],
      '分别插入中间的两个孔', '两个孔各有一根轴，合盖前看清楚', 'insert_axles'),
    step(2, '合上外壳', 'B', 'B 盘，另一片外壳', ['shell_b'],
      '对准双轴，合上两片外壳', '朝向一致，外壳合拢', 'close_shell'),
    step(3, '安装底件', 'C', 'C 盘，两个底部圆件', ['base_01', 'base_02'],
      '在两端各装一个底件', '两端都装好，再翻面', 'attach_bases'),
    step(4, '翻面装配', 'D', 'D 盘，圆盘和彩键模块', ['dial', 'buttons'],
      '翻到正面，按图分别装到对应一端', '两件齐全，位置与成品图一致', 'attach_modules'),
  ],
}

const racer: BuildDef = {
  id: 'racer',
  summary: '先立底盘，再上四轮，最后扣车壳。三步就能跑起来。',
  sourceLabel: '套内说明 · 3 步 · 9 件',
  evidence: 'official',
  parts: [
    part('chassis', '赛车底盘', 'base', 1, '#c8c8cf', '中央'),
    part('wheel_fl', '前左轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('wheel_fr', '前右轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('wheel_rl', '后左轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('wheel_rr', '后右轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('body', '车壳', 'shell', 1, '#d24b46', 'B 盘'),
    part('spoiler', '尾翼', 'wing', 1, '#3a3a40', 'C 盘'),
    part('helmet', '驾驶员', 'other', 1, '#e8c37a', 'C 盘'),
    part('sticker', '编号贴纸', 'other', 1, '#f0f0f4', 'C 盘'),
  ],
  steps: [
    step(1, '立底盘', 'center', '中央拼搭垫，赛车底盘', ['chassis'], '平坦面朝下放正', '四个轮轴孔朝外'),
    step(2, '装四轮', 'A', 'A 盘，四个轮子', ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'],
      '按对角顺序压入轮轴', '四个轮子都能自由转动'),
    step(3, '扣车壳', 'B', 'B 盘车壳 + C 盘尾翼与贴纸', ['body', 'spoiler', 'helmet', 'sticker'],
      '先扣车壳，再插尾翼、放驾驶员', '车壳四角都压实，尾翼朝后'),
  ],
}

const needle: BuildDef = {
  id: 'needle',
  summary: '底座、塔身、塔冠、针尖，四段从下往上叠。',
  sourceLabel: '套内说明 · 4 步 · 7 件',
  evidence: 'official',
  parts: [
    part('base', '方形底座', 'base', 1, '#8f8f96', '中央'),
    part('leg_a', '支撑腿 A', 'brick', 1, '#b6b6bd', 'A 盘'),
    part('leg_b', '支撑腿 B', 'brick', 1, '#b6b6bd', 'A 盘'),
    part('leg_c', '支撑腿 C', 'brick', 1, '#b6b6bd', 'A 盘'),
    part('saucer', '碟形观景层', 'base', 1, '#d8d8de', 'B 盘'),
    part('spire', '塔尖立柱', 'axle', 1, '#c9c9d0', 'C 盘'),
    part('tip', '针尖', 'other', 1, '#e8e8ee', 'C 盘'),
  ],
  steps: [
    step(1, '立底座', 'center', '中央拼搭垫，方形底座', ['base'], '四角对准台面', '底座水平不晃'),
    step(2, '搭三条腿', 'A', 'A 盘，三根支撑腿', ['leg_a', 'leg_b', 'leg_c'],
      '均匀分布插入底座三孔', '三条腿等长、不歪'),
    step(3, '放观景层', 'B', 'B 盘，碟形观景层', ['saucer'], '居中压在三腿顶端', '碟面与台面平行'),
    step(4, '收塔尖', 'C', 'C 盘，立柱与针尖', ['spire', 'tip'], '先立柱再插针尖', '针尖竖直、能立住'),
  ],
}

const hancock: BuildDef = {
  id: 'hancock',
  summary: '三段塔身逐层加高，最后压顶冠。越高越要对齐。',
  sourceLabel: '套内说明 · 3 步 · 6 件',
  evidence: 'official',
  parts: [
    part('base', '广场底座', 'base', 1, '#9a9aa1', '中央'),
    part('body_a', '塔身下层', 'brick', 1, '#c4c4cb', 'A 盘'),
    part('body_b', '塔身中层', 'brick', 1, '#c4c4cb', 'A 盘'),
    part('body_c', '塔身上层', 'brick', 1, '#c4c4cb', 'B 盘'),
    part('crown', '顶冠', 'base', 1, '#d6d6dc', 'B 盘'),
    part('antenna', '天线', 'axle', 1, '#3a3a40', 'C 盘'),
  ],
  steps: [
    step(1, '铺底座', 'center', '中央拼搭垫，广场底座', ['base'], '正面朝前摆正', '底座前缘与视线平行'),
    step(2, '叠三层塔身', 'A', 'A 盘与 B 盘，三层塔身', ['body_a', 'body_b', 'body_c'],
      '从下往上一层层压紧', '每层缩进一致，不歪'),
    step(3, '压顶冠', 'B', 'B 盘顶冠 + C 盘天线', ['crown', 'antenna'], '先压顶冠再插天线', '顶冠四角对齐，天线竖直'),
  ],
}

const chrysler: BuildDef = {
  id: 'chrysler',
  summary: '底座、塔身、五层收尖的冠顶，一层层往上收。',
  sourceLabel: '套内说明 · 3 步 · 7 件',
  evidence: 'official',
  parts: [
    part('base', '入口底座', 'base', 1, '#9a9aa1', '中央'),
    part('body', '塔身', 'brick', 1, '#d9cba8', 'A 盘'),
    part('crown_1', '冠顶第一层', 'other', 1, '#e6dcc0', 'B 盘'),
    part('crown_2', '冠顶第二层', 'other', 1, '#e6dcc0', 'B 盘'),
    part('crown_3', '冠顶第三层', 'other', 1, '#e6dcc0', 'B 盘'),
    part('crown_4', '冠顶第四层', 'other', 1, '#e6dcc0', 'C 盘'),
    part('spire', '尖顶', 'axle', 1, '#f0ead6', 'C 盘'),
  ],
  steps: [
    step(1, '立底座与塔身', 'center', '中央底座 + A 盘塔身', ['base', 'body'], '底座摆正后压上塔身', '塔身与底座同轴'),
    step(2, '叠冠顶', 'B', 'B 盘，三层冠顶', ['crown_1', 'crown_2', 'crown_3'],
      '从大到小，依次收进去', '每层都卡进下一层的凹槽'),
    step(3, '收尖', 'C', 'C 盘，第四层与尖顶', ['crown_4', 'spire'], '先第四层，再插尖顶', '尖顶垂直，不偏斜'),
  ],
}

const plane: BuildDef = {
  id: 'plane',
  summary: '机身躺平，插机翼，再装尾翼和起落架。',
  sourceLabel: '套内说明 · 3 步 · 8 件',
  evidence: 'official',
  parts: [
    part('body', '机身', 'shell', 1, '#e9e9ef', '中央'),
    part('wing_l', '左机翼', 'wing', 1, '#c8443f', 'A 盘'),
    part('wing_r', '右机翼', 'wing', 1, '#c8443f', 'A 盘'),
    part('tail_l', '左尾翼', 'wing', 1, '#c8443f', 'B 盘'),
    part('tail_r', '右尾翼', 'wing', 1, '#c8443f', 'B 盘'),
    part('gear_f', '前起落架', 'wheel', 1, '#3a3a40', 'C 盘'),
    part('gear_b', '后起落架', 'wheel', 1, '#3a3a40', 'C 盘'),
    part('engine', '发动机', 'base', 1, '#b9b9c2', 'C 盘'),
  ],
  steps: [
    step(1, '摆机身', 'center', '中央拼搭垫，机身', ['body'], '机头朝前放平', '机身中线对准视线'),
    step(2, '插机翼', 'A', 'A 盘，左右机翼', ['wing_l', 'wing_r'], '两侧对称插入', '两翼等高、不松动'),
    step(3, '装尾翼与起落架', 'B', 'B 盘尾翼 + C 盘起落架', ['tail_l', 'tail_r', 'gear_f', 'gear_b', 'engine'],
      '尾翼先装，再压起落架和发动机', '三点着地，机身水平'),
  ],
}

const snowman: BuildDef = {
  id: 'snowman',
  summary: '两个雪球叠起来，再戴帽子围围巾。从下往上。',
  sourceLabel: '套内说明 · 3 步 · 7 件',
  evidence: 'official',
  parts: [
    part('ball_b', '下身雪球', 'base', 1, '#f2f2f5', '中央'),
    part('ball_t', '上身雪球', 'base', 1, '#f7f7fa', 'A 盘'),
    part('head', '头部', 'base', 1, '#ffffff', 'A 盘'),
    part('scarf', '围巾', 'other', 1, '#c8443f', 'A 盘'),
    part('hat', '帽子', 'other', 1, '#3a3a40', 'B 盘'),
    part('nose', '胡萝卜鼻子', 'other', 1, '#e08a3c', 'B 盘'),
    part('buttons', '纽扣', 'other', 3, '#2a2a2e', 'B 盘'),
  ],
  steps: [
    step(1, '叠雪球', 'center', '中央 + A 盘雪球', ['ball_b', 'ball_t'], '大球在下、小球在上压稳', '两个球心在同一竖线上'),
    step(2, '安头与围巾', 'A', 'A 盘，头部与围巾', ['head', 'scarf'], '头部轻压，围巾围在接缝处', '头不歪，围巾盖住接缝'),
    step(3, '戴帽装脸', 'B', 'B 盘，帽子、鼻子、纽扣', ['hat', 'nose', 'buttons'],
      '先戴帽，再插鼻子、点纽扣', '鼻子朝正前方，纽扣成一条线'),
  ],
}

const tractor: BuildDef = {
  id: 'tractor',
  summary: '底盘、四个轮子、驾驶舱和烟囱，四步成车。',
  sourceLabel: '套内说明 · 4 步 · 9 件',
  evidence: 'official',
  parts: [
    part('chassis', '底盘', 'base', 1, '#5a7a46', '中央'),
    part('wheel_l1', '后左大轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('wheel_r1', '后右大轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('wheel_l2', '前左小轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('wheel_r2', '前右小轮', 'wheel', 1, '#2a2a2e', 'A 盘'),
    part('cabin', '驾驶舱', 'shell', 1, '#6f8f54', 'B 盘'),
    part('roof', '顶棚', 'wing', 1, '#3a3a40', 'C 盘'),
    part('pipe', '烟囱', 'axle', 1, '#8a8a92', 'C 盘'),
    part('seat', '座椅', 'other', 1, '#c8a45a', 'C 盘'),
  ],
  steps: [
    step(1, '立底盘', 'center', '中央拼搭垫，底盘', ['chassis'], '平面朝下摆正', '前后轴孔都朝外'),
    step(2, '装四轮', 'A', 'A 盘，四个轮子', ['wheel_l1', 'wheel_r1', 'wheel_l2', 'wheel_r2'],
      '大轮在后、小轮在前', '四个轮子都着地'),
    step(3, '搭驾驶舱', 'B', 'B 盘舱体 + C 盘座椅', ['cabin', 'seat'], '舱体压进底盘卡槽，座椅放舱内', '舱体不歪，座椅朝前'),
    step(4, '收顶棚与烟囱', 'C', 'C 盘，顶棚和烟囱', ['roof', 'pipe'], '顶棚扣上，烟囱插在前部', '顶棚压紧，烟囱竖直'),
  ],
}

export const builds: BuildDef[] = [handle, racer, needle, hancock, chrysler, plane, snowman, tractor]

export function getBuild(id: string | undefined): BuildDef | undefined {
  if (!id) return undefined
  return builds.find((b) => b.id === id)
}

export function buildParts(build: BuildDef | undefined): PartDef[] {
  return build?.parts ?? []
}

/** 按盘位分组：台面准备时每个盘应该放什么 */
export function partsByZone(build: BuildDef | undefined): Array<{ zone: Zone; parts: PartDef[] }> {
  const zones: Zone[] = ['A', 'B', 'C', 'D']
  return zones.map((zone) => ({
    zone,
    parts: (build?.parts ?? []).filter((p) => p.zone === `${zone} 盘`),
  }))
}