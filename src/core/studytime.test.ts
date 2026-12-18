import { describe, expect, it } from 'vitest'
import { INITIAL_TIMER, start } from './pomodoro'
import {
  addCompletedWork,
  dailyCompletedWorks,
  dailyStudyMs,
  dayKey,
  emptyStudyTime,
  parseStudyTime,
  StudyTimeFormatError,
  segmentsOn,
  serializeStudyTime,
  upsertSegment,
  withTimer,
} from './studytime'

const MIN = 60_000
// 日付はローカル時刻で組み立て、実行環境のタイムゾーンに依存しないようにする
const local = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m)
const seg = (a: Date, b: Date) => ({ start: a.toISOString(), end: b.toISOString() })

describe('日ごとの学習時間', () => {
  it('同じ日の区間を合計する', () => {
    const totals = dailyStudyMs([
      seg(local(10, 9), local(10, 9, 25)),
      seg(local(10, 13), local(10, 13, 50)),
    ])
    expect(totals.get('2026-03-10')).toBe(75 * MIN)
    expect(totals.size).toBe(1)
  })

  it('日をまたぐ区間は 0 時で分けて両方の日に数える', () => {
    const totals = dailyStudyMs([seg(local(10, 23, 50), local(11, 0, 15))])
    expect(totals.get('2026-03-10')).toBe(10 * MIN)
    expect(totals.get('2026-03-11')).toBe(15 * MIN)
  })

  it('その日の部分だけの区間を返す', () => {
    const segments = [seg(local(10, 23, 50), local(11, 0, 15)), seg(local(11, 8), local(11, 8, 25))]
    expect(segmentsOn(segments, '2026-03-11')).toEqual([
      seg(local(11, 0), local(11, 0, 15)),
      seg(local(11, 8), local(11, 8, 25)),
    ])
    expect(segmentsOn(segments, '2026-03-12')).toEqual([])
  })

  it('終えた作業の回数を日ごとに数える', () => {
    let data = emptyStudyTime()
    data = addCompletedWork(data, local(10, 9, 25))
    data = addCompletedWork(data, local(10, 10, 0))
    data = addCompletedWork(data, local(11, 9, 0))
    const counts = dailyCompletedWorks(data.completedWorks)
    expect(counts.get('2026-03-10')).toBe(2)
    expect(counts.get('2026-03-11')).toBe(1)
  })

  it('日付のキーはローカル時刻の年月日', () => {
    expect(dayKey(local(5, 0, 0))).toBe('2026-03-05')
    expect(dayKey(local(5, 23, 59))).toBe('2026-03-05')
  })
})

describe('区間の途中保存', () => {
  it('同じ開始日時の区間は置き換え、違えば足す', () => {
    let data = emptyStudyTime()
    data = upsertSegment(data, seg(local(10, 9), local(10, 9, 5)))
    data = upsertSegment(data, seg(local(10, 9), local(10, 9, 10)))
    expect(data.segments).toEqual([seg(local(10, 9), local(10, 9, 10))])
    data = upsertSegment(data, seg(local(10, 10), local(10, 10, 1)))
    expect(data.segments).toHaveLength(2)
  })
})

describe('保存と読み込み', () => {
  it('未保存なら空の記録', () => {
    expect(parseStudyTime(null)).toEqual(emptyStudyTime())
    expect(parseStudyTime('  ')).toEqual(emptyStudyTime())
  })

  it('保存した記録を読み戻す。動いていたタイマーは保存時の残り時間で一時停止として戻す', () => {
    const now = local(10, 9).getTime()
    const timer = start(INITIAL_TIMER, { ...emptySettings() }, now)
    let data = upsertSegment(emptyStudyTime(), seg(local(10, 9), local(10, 9, 5)))
    data = withTimer(data, timer, now + 5 * MIN)
    const loaded = parseStudyTime(serializeStudyTime(data))
    expect(loaded.segments).toEqual(data.segments)
    expect(loaded.timer).toEqual({
      ...INITIAL_TIMER,
      status: 'paused',
      remainingMs: 20 * MIN,
    })
  })

  it('壊れた JSON と未対応の版は例外にする（既存のファイルを空で上書きしないため）', () => {
    expect(() => parseStudyTime('{oops')).toThrow(StudyTimeFormatError)
    expect(() => parseStudyTime('{"version":99,"segments":[]}')).toThrow(StudyTimeFormatError)
    expect(() => parseStudyTime('{"version":1}')).toThrow(StudyTimeFormatError)
  })

  it('不正な区間だけを読み飛ばす', () => {
    const json = JSON.stringify({
      version: 1,
      segments: [{ start: 'x', end: 'y' }, seg(local(10, 9), local(10, 9, 5))],
      completedWorks: ['bad', local(10, 9, 25).toISOString()],
      timer: null,
    })
    const data = parseStudyTime(json)
    expect(data.segments).toHaveLength(1)
    expect(data.completedWorks).toHaveLength(1)
  })
})

function emptySettings() {
  return {
    workMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    longBreakEvery: 4,
    autoStartNext: false,
    notify: false,
  }
}
