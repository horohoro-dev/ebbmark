import { describe, expect, it } from 'vitest'
import { activeSnoozed, isSnoozed, parseSnoozed, snooze, unsnooze } from './snooze'

// 端末の時刻での日時
const morning = new Date(2026, 2, 10, 9, 0, 0)
const lateNight = new Date(2026, 2, 10, 23, 59, 0)
const nextDay = new Date(2026, 2, 11, 0, 0, 0)

describe('今日は出さない', () => {
  it('保留した日のうちは保留中で、翌日の午前0時に解除される', () => {
    const s = snooze({}, 'q1', morning)
    expect(isSnoozed(s, 'q1', morning)).toBe(true)
    expect(isSnoozed(s, 'q1', lateNight)).toBe(true)
    expect(isSnoozed(s, 'q1', nextDay)).toBe(false)
    expect(isSnoozed(s, 'q2', morning)).toBe(false)
    expect([...activeSnoozed(s, morning)]).toEqual(['q1'])
    expect(activeSnoozed(s, nextDay).size).toBe(0)
  })

  it('手動で解除できる。ほかの問題の保留は残る', () => {
    let s = snooze({}, 'q1', morning)
    s = snooze(s, 'q2', morning)
    s = unsnooze(s, 'q1', morning)
    expect([...activeSnoozed(s, morning)]).toEqual(['q2'])
  })

  it('保存するときに前日以前の保留を取り除く', () => {
    const old = snooze({}, 'old', new Date(2026, 2, 9, 12, 0, 0))
    expect(snooze(old, 'q1', morning)).toEqual({ q1: '2026-03-10' })
    expect(unsnooze(old, 'q1', morning)).toEqual({})
  })

  it('元の値は変えない', () => {
    const s = snooze({}, 'q1', morning)
    unsnooze(s, 'q1', morning)
    snooze(s, 'q2', morning)
    expect(s).toEqual({ q1: '2026-03-10' })
  })

  it('保存されていた値のうち、形式に合わない項目は捨てる', () => {
    expect(parseSnoozed({ a: '2026-03-10', b: 3, c: 'tomorrow' })).toEqual({ a: '2026-03-10' })
    expect(parseSnoozed(null)).toEqual({})
    expect(parseSnoozed(['2026-03-10'])).toEqual({})
  })
})
