/**
 * 出題順。期限が来た復習問題を先に出し、次に新しい問題を1日の上限まで出す。
 * 同じ条件の問題の中ではランダムに選ぶ。
 */
import type { HistoryData } from './history'
import { pickRandom, type Rng } from './random'
import type { Question } from './types'

/** 端末の時刻での日付（YYYY-MM-DD）。1日の区切りは午前0時 */
export function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 今日はじめて回答した（新しい問題として出題した）問題の数 */
export function newIntroducedToday(history: HistoryData, now: Date): number {
  const today = dayKey(now)
  let count = 0
  for (const h of Object.values(history.cards)) {
    const first = h.reviews[0]
    if (first && dayKey(new Date(first.at)) === today) count++
  }
  return count
}

export interface QueueStatus {
  /** 期限が来た復習問題 */
  due: Question[]
  /** まだ一度も回答していない問題 */
  fresh: Question[]
  /** 今日これから出せる新しい問題の数 */
  newRemaining: number
  /** 期限がまだ来ていない問題のうち、最も早い次回の出題日時 */
  nextDueAt: Date | null
  /** 今日は出さない（保留中の）問題の数 */
  snoozed: number
}

export function queueStatus(
  questions: readonly Question[],
  history: HistoryData,
  now: Date,
  newPerDay: number,
  /** 今日は出さない問題の ID。期限や新しい問題の上限に関係なく出題しない */
  snoozed: ReadonlySet<string> = new Set(),
): QueueStatus {
  const due: Question[] = []
  const fresh: Question[] = []
  let nextDueAt: Date | null = null
  let snoozedCount = 0
  for (const q of questions) {
    if (snoozed.has(q.id)) {
      snoozedCount++
      continue
    }
    const h = history.cards[q.id]
    if (!h || h.reviews.length === 0) {
      fresh.push(q)
      continue
    }
    const dueAt = new Date(h.card.dueAt)
    if (dueAt.getTime() <= now.getTime()) due.push(q)
    else if (!nextDueAt || dueAt < nextDueAt) nextDueAt = dueAt
  }
  const newRemaining = Math.max(
    0,
    Math.min(fresh.length, newPerDay - newIntroducedToday(history, now)),
  )
  return { due, fresh, newRemaining, nextDueAt, snoozed: snoozedCount }
}

export type NextPick =
  { question: Question; reason: 'due' | 'new' } | { question: null; nextDueAt: Date | null }

/**
 * 次に出す問題を選ぶ。
 * avoidId には直前に出した問題を渡す。ほかに候補があれば同じ問題を続けて出さない。
 */
export function pickNext(
  questions: readonly Question[],
  history: HistoryData,
  now: Date,
  newPerDay: number,
  rng: Rng,
  avoidId?: string,
  snoozed: ReadonlySet<string> = new Set(),
): NextPick {
  const status = queueStatus(questions, history, now, newPerDay, snoozed)
  const choose = (list: Question[]) => {
    const others = list.filter((q) => q.id !== avoidId)
    return pickRandom(others.length > 0 ? others : list, rng)
  }
  const due = choose(status.due)
  if (due) return { question: due, reason: 'due' }
  if (status.newRemaining > 0) {
    const fresh = choose(status.fresh)
    if (fresh) return { question: fresh, reason: 'new' }
  }
  return { question: null, nextDueAt: status.nextDueAt }
}
