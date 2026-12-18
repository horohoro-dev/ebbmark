import { describe, expect, it } from 'vitest'
import { dailyReviews, monthGrid, sumMonth } from './calendar'
import type { HistoryData, ReviewEntry } from './history'

const at = (d: number, h: number) => new Date(2026, 2, d, h).toISOString()
const review = (iso: string, correct: boolean): ReviewEntry => ({
  at: iso,
  grade: correct ? 3 : 1,
  correct,
  mode: 'self',
  before: null,
  dueAt: iso,
})
const card = (reviews: ReviewEntry[]) => ({
  card: { due: '', dueAt: '' } as never,
  reviews,
})

describe('日ごとの回答の集計', () => {
  const history: HistoryData = {
    version: 1,
    cards: {
      'q-b': card([review(at(10, 9), false), review(at(10, 21), true), review(at(11, 8), true)]),
      'q-a': card([review(at(10, 10), true)]),
    },
  }

  it('回答数・正解数・解いた問題を日ごとにまとめる', () => {
    const days = dailyReviews(history)
    expect(days.get('2026-03-10')).toEqual({
      answered: 3,
      correct: 2,
      questions: [
        { id: 'q-b', answered: 2, correct: 1 },
        { id: 'q-a', answered: 1, correct: 1 },
      ],
    })
    expect(days.get('2026-03-11')).toEqual({
      answered: 1,
      correct: 1,
      questions: [{ id: 'q-b', answered: 1, correct: 1 }],
    })
    expect(days.has('2026-03-12')).toBe(false)
  })

  it('月の合計', () => {
    const days = dailyReviews(history)
    expect(sumMonth(days, 2026, 2, (d) => d.answered)).toBe(4)
    expect(sumMonth(days, 2026, 3, (d) => d.answered)).toBe(0)
  })
})

describe('月の並び', () => {
  it('日曜始まりで週ごとに並べ、前後の空きは null', () => {
    // 2026年3月1日は日曜、31日まで
    const weeks = monthGrid(2026, 2)
    expect(weeks).toHaveLength(5)
    expect(weeks[0]?.[0]).toBe('2026-03-01')
    expect(weeks[4]).toEqual(['2026-03-29', '2026-03-30', '2026-03-31', null, null, null, null])
  })

  it('月の途中の曜日から始まる月', () => {
    // 2026年4月1日は水曜
    const weeks = monthGrid(2026, 3)
    expect(weeks[0]).toEqual([
      null,
      null,
      null,
      '2026-04-01',
      '2026-04-02',
      '2026-04-03',
      '2026-04-04',
    ])
    expect(weeks.every((w) => w.length === 7)).toBe(true)
  })
})
