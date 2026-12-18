import { describe, expect, it } from 'vitest'
import { DEFAULT_POMODORO } from './pomodoro'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('保存した値を読み、範囲外の上限は丸める', () => {
    expect(parseSettings('{"version":1,"workspacePath":"/w","newPerDay":5}')).toEqual({
      version: 1,
      workspacePath: '/w',
      newPerDay: 5,
      pomodoro: DEFAULT_POMODORO,
      snoozed: {},
    })
    expect(parseSettings('{"newPerDay":-3}').newPerDay).toBe(0)
    expect(parseSettings('{"newPerDay":2.7}').newPerDay).toBe(2)
  })
  it('今日は出さない問題を読む。古い設定（項目なし）は空', () => {
    expect(parseSettings('{"snoozed":{"q1":"2026-03-10","q2":5}}').snoozed).toEqual({
      q1: '2026-03-10',
    })
    expect(parseSettings('{"newPerDay":5}').snoozed).toEqual({})
  })
  it('未保存・壊れた設定は既定値', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS)
  })
  it('ポモドーロの項目がない古い設定は既定値で補う', () => {
    expect(parseSettings('{"version":1,"workspacePath":null,"newPerDay":20}').pomodoro).toEqual(
      DEFAULT_POMODORO,
    )
  })
  it('ポモドーロの設定を読み、範囲外の値は丸め、不正な値は既定値にする', () => {
    const s = parseSettings(
      JSON.stringify({
        pomodoro: {
          workMinutes: 50,
          shortBreakMinutes: 0,
          longBreakMinutes: 9999,
          longBreakEvery: 'x',
          autoStartNext: true,
          notify: false,
        },
      }),
    )
    expect(s.pomodoro).toEqual({
      workMinutes: 50,
      shortBreakMinutes: 1,
      longBreakMinutes: 600,
      longBreakEvery: 4,
      autoStartNext: true,
      notify: false,
    })
  })
})
