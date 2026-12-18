/**
 * 「今日は出さない」（保留）。分からなすぎる問題に何度も当たらないよう、その日のあいだ出題から外す。
 *
 * - 問題の ID と、保留した日（端末の時刻での YYYY-MM-DD）を結び付けて設定に保存する
 * - 翌日の午前0時になると自動で解除される。サマリーや詳細から手動でも解除できる
 * - 学習履歴と FSRS のカード状態は変えない。翌日以降は、ふだんどおり期限に従って出題する
 */
import { dayKey } from './queue'

/** ID → 保留した日（YYYY-MM-DD） */
export type Snoozed = Readonly<Record<string, string>>

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** 今日保留している問題の ID */
export function activeSnoozed(snoozed: Snoozed, now: Date): Set<string> {
  const today = dayKey(now)
  const ids = new Set<string>()
  for (const [id, day] of Object.entries(snoozed)) {
    if (day === today) ids.add(id)
  }
  return ids
}

export function isSnoozed(snoozed: Snoozed, id: string, now: Date): boolean {
  return snoozed[id] === dayKey(now)
}

/** 前日以前の保留を取り除く */
function pruned(snoozed: Snoozed, now: Date): Record<string, string> {
  const today = dayKey(now)
  const next: Record<string, string> = {}
  for (const [id, day] of Object.entries(snoozed)) {
    if (day === today) next[id] = day
  }
  return next
}

/** 今日のあいだ保留する。元の値は変えず、新しい値を返す */
export function snooze(snoozed: Snoozed, id: string, now: Date): Snoozed {
  return { ...pruned(snoozed, now), [id]: dayKey(now) }
}

/** 保留を解除する */
export function unsnooze(snoozed: Snoozed, id: string, now: Date): Snoozed {
  const next = pruned(snoozed, now)
  delete next[id]
  return next
}

/** 保存されていた値を読む。形式に合わない項目は捨てる */
export function parseSnoozed(raw: unknown): Snoozed {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const result: Record<string, string> = {}
  for (const [id, day] of Object.entries(raw)) {
    if (typeof day === 'string' && DAY_PATTERN.test(day)) result[id] = day
  }
  return result
}
