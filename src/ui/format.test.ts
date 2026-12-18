import { describe, expect, it } from 'vitest'
import { formatClock, formatDuration } from './format'

describe('formatDuration', () => {
  it('時間と分で表す', () => {
    expect(formatDuration(0)).toBe('0分')
    expect(formatDuration(30_000)).toBe('1分未満')
    expect(formatDuration(25 * 60_000)).toBe('25分')
    expect(formatDuration(120 * 60_000)).toBe('2時間')
    expect(formatDuration(95 * 60_000 + 59_000)).toBe('1時間35分')
  })
})

describe('formatClock', () => {
  it('分と秒、1時間以上は時も表し、秒は切り上げる', () => {
    expect(formatClock(25 * 60_000)).toBe('25:00')
    expect(formatClock(59_001)).toBe('01:00')
    expect(formatClock(5_000)).toBe('00:05')
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(90 * 60_000)).toBe('1:30:00')
  })
})
