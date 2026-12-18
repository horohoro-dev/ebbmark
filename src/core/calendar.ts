/** カレンダーの集計。学習履歴と学習時間を読むだけで、変更はしない */
import type { HistoryData } from './history'
import { dayKey } from './studytime'

export interface QuestionOfDay {
  id: string
  answered: number
  correct: number
}

export interface DayReviews {
  /** 回答の回数（同じ問題を2回解けば2） */
  answered: number
  correct: number
  /** その日に解いた問題。最初に解いた順 */
  questions: QuestionOfDay[]
}

/** 日ごとの回答の集計。日付は回答した日時（ローカル時刻）で決める */
export function dailyReviews(history: HistoryData): Map<string, DayReviews> {
  const entries: { at: string; id: string; correct: boolean }[] = []
  for (const [id, card] of Object.entries(history.cards)) {
    for (const r of card.reviews) entries.push({ at: r.at, id, correct: r.correct })
  }
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const days = new Map<string, DayReviews>()
  const perQuestion = new Map<string, Map<string, QuestionOfDay>>()
  for (const e of entries) {
    const key = dayKey(new Date(e.at))
    let day = days.get(key)
    let qs = perQuestion.get(key)
    if (!day || !qs) {
      day = { answered: 0, correct: 0, questions: [] }
      qs = new Map()
      days.set(key, day)
      perQuestion.set(key, qs)
    }
    day.answered += 1
    if (e.correct) day.correct += 1
    let q = qs.get(e.id)
    if (!q) {
      q = { id: e.id, answered: 0, correct: 0 }
      qs.set(e.id, q)
      day.questions.push(q)
    }
    q.answered += 1
    if (e.correct) q.correct += 1
  }
  return days
}

/**
 * 月のカレンダーの並び。週ごとに7日（日曜始まり）で、その月でない日は null。
 * month は 0 始まり（1月 = 0）。
 */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (string | null)[] = Array.from({ length: first.getDay() }, () => null)
  for (let d = 1; d <= days; d++) cells.push(dayKey(new Date(year, month, d)))
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** 月（YYYY-MM）に入る日の値を合計する */
export function sumMonth<T>(
  map: ReadonlyMap<string, T>,
  year: number,
  month: number,
  pick: (value: T) => number,
): number {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`
  let sum = 0
  for (const [key, value] of map) if (key.startsWith(prefix)) sum += pick(value)
  return sum
}
