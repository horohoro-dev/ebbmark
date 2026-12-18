import { beforeAll, describe, expect, it } from 'vitest'
import { emptyHistory, type HistoryData, recordReview } from './history'
import { dayKey, newIntroducedToday, pickNext, queueStatus } from './queue'
import { seededRng } from './random'
import { createSrs, type Srs } from './srs'
import type { Question } from './types'

let srs: Srs
beforeAll(async () => {
  srs = await createSrs()
})

const q = (id: string): Question => ({
  id,
  title: id,
  kind: 'self',
  file: 'a.md',
  line: 1,
  prompt: 'p',
  choices: [],
  answer: 'a',
  explanation: null,
})

// 端末の時刻での 2026-03-10 10:00
const today = new Date(2026, 2, 10, 10, 0, 0)
const yesterday = new Date(2026, 2, 9, 10, 0, 0)
const longAgo = new Date(2026, 0, 1, 10, 0, 0)

function answered(h: HistoryData, id: string, at: Date, grade: 1 | 2 | 3 | 4 = 3) {
  return recordReview(h, srs, { id, grade, correct: grade !== 1, mode: 'self', now: at })
}

describe('出題順', () => {
  it('期限が来た復習問題を新しい問題より先に出す', () => {
    let h = emptyHistory()
    h = answered(h, 'old', longAgo) // 期限切れ
    const qs = [q('new-1'), q('old'), q('new-2')]
    const pick = pickNext(qs, h, today, 20, seededRng(1))
    expect(pick).toMatchObject({ reason: 'due', question: { id: 'old' } })
  })

  it('期限が来ていない問題は出さない', () => {
    const h = answered(emptyHistory(), 'done', today)
    const pick = pickNext([q('done')], h, today, 20, seededRng(1))
    expect(pick.question).toBeNull()
    if (pick.question === null)
      expect(pick.nextDueAt).toEqual(new Date(h.cards.done?.card.dueAt as string))
  })

  it('もう一度（Again）の問題は数分後に再び期限が来る', () => {
    const h = answered(emptyHistory(), 'miss', today, 1)
    expect(pickNext([q('miss')], h, today, 0, seededRng(1)).question).toBeNull()
    const later = new Date(today.getTime() + 2 * 60 * 1000)
    expect(pickNext([q('miss')], h, later, 0, seededRng(1))).toMatchObject({ reason: 'due' })
  })

  it('新しい問題は1日の上限まで。上限は今日はじめて回答した数で数える', () => {
    let h = emptyHistory()
    h = answered(h, 'a', yesterday) // 昨日の分は数えない
    h = answered(h, 'b', today)
    h = answered(h, 'c', today)
    expect(newIntroducedToday(h, today)).toBe(2)
    const qs = ['a', 'b', 'c', 'd', 'e', 'f'].map(q)
    expect(queueStatus(qs, h, today, 3).newRemaining).toBe(1)
    expect(pickNext(qs, h, today, 3, seededRng(1))).toMatchObject({ reason: 'new' })
    expect(pickNext(qs, h, today, 2, seededRng(1)).question).toBeNull()
  })

  it('同じ条件の問題はランダムに選ぶ', () => {
    const qs = ['a', 'b', 'c', 'd'].map(q)
    const rng = seededRng(5)
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const p = pickNext(qs, emptyHistory(), today, 20, rng)
      if (p.question) seen.add(p.question.id)
    }
    expect(seen).toEqual(new Set(['a', 'b', 'c', 'd']))
  })

  it('ほかに候補があれば直前の問題を続けて出さない', () => {
    const qs = ['a', 'b'].map(q)
    for (let s = 0; s < 50; s++) {
      expect(pickNext(qs, emptyHistory(), today, 20, seededRng(s), 'a').question?.id).toBe('b')
    }
    expect(pickNext([q('a')], emptyHistory(), today, 20, seededRng(1), 'a').question?.id).toBe('a')
  })

  it('ワークスペースにない ID の履歴は出題に影響しない', () => {
    const h = answered(emptyHistory(), 'gone', longAgo)
    expect(pickNext([q('x')], h, today, 20, seededRng(1))).toMatchObject({
      reason: 'new',
      question: { id: 'x' },
    })
  })

  it('今日は出さない問題は、期限が来ていても新しい問題でも出さない', () => {
    let h = emptyHistory()
    h = answered(h, 'old', longAgo) // 期限切れ
    const qs = [q('old'), q('new')]
    const hidden = new Set(['old', 'new'])
    const status = queueStatus(qs, h, today, 20, hidden)
    expect(status).toMatchObject({ due: [], fresh: [], newRemaining: 0, snoozed: 2 })
    expect(pickNext(qs, h, today, 20, seededRng(1), undefined, hidden).question).toBeNull()
    expect(pickNext(qs, h, today, 20, seededRng(1), undefined, new Set(['old']))).toMatchObject({
      reason: 'new',
      question: { id: 'new' },
    })
  })

  it('dayKey は端末の時刻の日付', () => {
    expect(dayKey(new Date(2026, 0, 2, 0, 5))).toBe('2026-01-02')
    expect(dayKey(new Date(2026, 0, 1, 23, 55))).toBe('2026-01-01')
  })
})
