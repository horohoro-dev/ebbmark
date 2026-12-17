import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('保存した値を読み、範囲外の上限は丸める', () => {
    expect(parseSettings('{"version":1,"workspacePath":"/w","newPerDay":5}')).toEqual({
      version: 1,
      workspacePath: '/w',
      newPerDay: 5,
    })
    expect(parseSettings('{"newPerDay":-3}').newPerDay).toBe(0)
    expect(parseSettings('{"newPerDay":2.7}').newPerDay).toBe(2)
  })
  it('未保存・壊れた設定は既定値', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS)
  })
})
