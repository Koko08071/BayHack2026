/**
 * 创作方案的状态文案与 sessionStorage 存取。
 * 从 CreateHub 抽出来，方案页（CreateRunPage）与对话页共用，避免互相依赖整个页面。
 */

import type { CreatePlan, PlanStatus } from '../../domain/types'

export type PlanTone = 'plain' | 'warm' | 'green'

export const PLAN_STATUS_META: Record<PlanStatus, { label: string; tone: PlanTone }> = {
  reference: { label: '创意参考', tone: 'plain' },
  trial: { label: '需要补充或试拼', tone: 'warm' },
  followable: { label: '可以跟搭', tone: 'green' },
}

/** 用一段人话说清这个状态意味着什么 */
export const PLAN_STATUS_MEANING: Record<PlanStatus, string> = {
  reference:
    '这只是造型上的参考。小搭还没有足够的依据，不能保证手边的件一定搭得出来；想试的话，先把它当成一个方向。',
  trial: '整体思路可行，但有一两处还不确定，要先动手试一次。试过了再照着步骤走，能少走弯路。',
  followable: '步骤和手边的材料对得上，可以照着一步步搭；中途有不对的地方，随时可以停下来。',
}

const PLAN_KEY = 'matter.plans'
const STATUSES: PlanStatus[] = ['reference', 'trial', 'followable']

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function isCreatePlan(value: unknown): value is CreatePlan {
  const raw = asRecord(value)
  if (!raw) return false
  return (
    typeof raw.id === 'string' &&
    typeof raw.title === 'string' &&
    typeof raw.idea === 'string' &&
    STATUSES.includes(raw.status as PlanStatus) &&
    Array.isArray(raw.materials) &&
    Array.isArray(raw.unknowns) &&
    Array.isArray(raw.parts) &&
    Array.isArray(raw.steps)
  )
}

export function readStoredPlans(): CreatePlan[] {
  try {
    const raw = sessionStorage.getItem(PLAN_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isCreatePlan) : []
  } catch {
    return []
  }
}

/** 打开方案前把这一组方案留在 sessionStorage，方案页刷新后还能找到 */
export function rememberPlans(plans: CreatePlan[]): void {
  try {
    const rest = readStoredPlans().filter((old) => !plans.some((plan) => plan.id === old.id))
    const merged = [...plans, ...rest].slice(0, 10)
    sessionStorage.setItem(PLAN_KEY, JSON.stringify(merged))
  } catch {
    /* 隐私模式 / 配额不足：方案页仍可从 PREBUILT_PLANS 找到预置方案 */
  }
}