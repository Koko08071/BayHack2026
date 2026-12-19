/**
 * Guide 操作会话：一次「装」的纯状态机。
 *
 * 设计要点（来自 PRD REQ-03）：
 *  - 只前进，不倒推：确认一步才进入下一步，避免识别抖动导致界面乱跳；
 *  - 每一步都有「依据」：说明书 / 拆解记录 / 网络资料 / 试拼方案；
 *  - 状态可序列化：暂停、换人接手、隔天回来都能从同一个状态继续。
 */

import type { BuildDef, PartDef, StepDef } from './types'

export type Evidence = 'official' | 'recorded' | 'found' | 'trial'

export interface SessionState {
  buildId: string
  evidence: Evidence
  /** 已确认的步数（0 表示还没开始第一步） */
  done: number
  startedAt: number
  updatedAt: number
  status: 'active' | 'done'
  /** 每一步确认的时间，用于回放「我昨天做到哪」 */
  marks: number[]
}

export const EVIDENCE_LABEL: Record<Evidence, string> = {
  official: '官方说明书',
  recorded: '我的拆解记录',
  found: '网上找到的资料',
  trial: '试拼方案',
}

export function createSession(buildId: string, evidence: Evidence, at = Date.now()): SessionState {
  return {
    buildId,
    evidence,
    done: 0,
    startedAt: at,
    updatedAt: at,
    status: 'active',
    marks: [],
  }
}

export function totalSteps(build: BuildDef | undefined): number {
  return build?.steps.length ?? 0
}

export function currentStep(
  build: BuildDef | undefined,
  state: SessionState,
): StepDef | undefined {
  if (!build) return undefined
  return build.steps[state.done]
}

export function completedSteps(build: BuildDef | undefined, state: SessionState): StepDef[] {
  if (!build) return []
  return build.steps.slice(0, Math.min(state.done, build.steps.length))
}

/** 已经装到台面上的零件 id（含首片外壳的隐含前提） */
export function installedPartIds(build: BuildDef | undefined, state: SessionState): string[] {
  if (!build) return []
  const ids: string[] = []
  for (const step of completedSteps(build, state)) ids.push(...step.parts)
  return ids
}

/** 当前这一步还没装上的零件 */
export function pendingPartsOfStep(
  build: BuildDef | undefined,
  state: SessionState,
): PartDef[] {
  const step = currentStep(build, state)
  if (!step || !build) return []
  return build.parts.filter((p) => step.parts.includes(p.id))
}

export function isComplete(build: BuildDef | undefined, state: SessionState): boolean {
  const total = totalSteps(build)
  return total > 0 && state.done >= total
}

/**
 * 确认当前这一步装好，进入下一步。
 * 已完成、或 build 不存在时返回原状态（幂等，方便重复点击）。
 */
export function advance(
  build: BuildDef | undefined,
  state: SessionState,
  at = Date.now(),
): SessionState {
  if (!build) return state
  if (state.status === 'done') return state
  if (state.done >= build.steps.length) {
    return { ...state, status: 'done', updatedAt: at }
  }
  const done = state.done + 1
  return {
    ...state,
    done,
    updatedAt: at,
    status: done >= build.steps.length ? 'done' : 'active',
    marks: [...state.marks, at],
  }
}

/** 回到上一步（用户自己发现装错时，允许主动改正） */
export function retreat(state: SessionState, at = Date.now()): SessionState {
  if (state.done <= 0) return state
  const marks = state.marks.slice(0, -1)
  return { ...state, done: state.done - 1, marks, status: 'active', updatedAt: at }
}

export function progress(state: SessionState, build: BuildDef | undefined): {
  done: number
  total: number
  pct: number
} {
  const total = totalSteps(build)
  const done = Math.min(state.done, total)
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) }
}

/** 「下一件要拿什么」的文案：Guide 每一步的取件提示 */
export function pickupLine(build: BuildDef | undefined, state: SessionState): string {
  const step = currentStep(build, state)
  if (!step) return '全部步骤都确认过了'
  return `去${step.from}`
}
