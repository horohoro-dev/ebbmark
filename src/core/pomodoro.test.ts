import { describe, expect, it } from 'vitest'
import {
  DEFAULT_POMODORO,
  finishMessage,
  INITIAL_TIMER,
  liveSegment,
  nextPhase,
  type PomodoroSettings,
  pause,
  remainingMs,
  reset,
  restoreTimer,
  skip,
  start,
  type TimerState,
  tick,
} from './pomodoro'

const MIN = 60_000
const T0 = Date.parse('2026-03-10T00:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()
const settings: PomodoroSettings = {
  ...DEFAULT_POMODORO,
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 20,
  longBreakEvery: 3,
}

describe('開始と一時停止', () => {
  it('止まっている間は設定の長さを残り時間として表示する', () => {
    expect(remainingMs(INITIAL_TIMER, settings, T0)).toBe(25 * MIN)
    expect(remainingMs({ ...INITIAL_TIMER, phase: 'longBreak' }, settings, T0)).toBe(20 * MIN)
  })

  it('開始すると終了予定時刻を持ち、作業なら作業区間を始める', () => {
    const s = start(INITIAL_TIMER, settings, T0)
    expect(s.status).toBe('running')
    expect(s.endsAt).toBe(T0 + 25 * MIN)
    expect(s.segmentStart).toBe(iso(T0))
    expect(remainingMs(s, settings, T0 + 10 * MIN)).toBe(15 * MIN)
  })

  it('一時停止で残り時間を保ち、それまでの作業区間を返す。一時停止中は学習時間に数えない', () => {
    const running = start(INITIAL_TIMER, settings, T0)
    const paused = pause(running, T0 + 10 * MIN)
    expect(paused.state.status).toBe('paused')
    expect(paused.state.remainingMs).toBe(15 * MIN)
    expect(paused.segment).toEqual({ start: iso(T0), end: iso(T0 + 10 * MIN) })
    // 30分止めてから再開する
    const resumed = start(paused.state, settings, T0 + 40 * MIN)
    expect(resumed.endsAt).toBe(T0 + 55 * MIN)
    expect(resumed.segmentStart).toBe(iso(T0 + 40 * MIN))
    const done = tick(resumed, settings, T0 + 55 * MIN)
    expect(done.segment).toEqual({ start: iso(T0 + 40 * MIN), end: iso(T0 + 55 * MIN) })
    expect(done.finished).toBe('work')
  })

  it('休憩中の一時停止は作業区間を返さない', () => {
    const brk: TimerState = { ...INITIAL_TIMER, phase: 'shortBreak' }
    const running = start(brk, settings, T0)
    expect(running.segmentStart).toBeNull()
    expect(pause(running, T0 + MIN).segment).toBeNull()
  })

  it('設定を変えても、一時停止中の残り時間は変えない', () => {
    const paused = pause(start(INITIAL_TIMER, settings, T0), T0 + 5 * MIN).state
    expect(remainingMs(paused, { ...settings, workMinutes: 50 }, T0)).toBe(20 * MIN)
  })
})

describe('フェーズの終了', () => {
  it('時間が来る前は何もしない', () => {
    const running = start(INITIAL_TIMER, settings, T0)
    const r = tick(running, settings, T0 + 25 * MIN - 1)
    expect(r.finished).toBeNull()
    expect(r.state).toBe(running)
  })

  it('作業が終わると小休憩へ進み、作業区間は終了予定時刻で閉じる', () => {
    const running = start(INITIAL_TIMER, settings, T0)
    // 画面の更新が遅れて 3 分後に気づいた場合も、学習時間は 25 分
    const r = tick(running, settings, T0 + 28 * MIN)
    expect(r.finished).toBe('work')
    expect(r.completedWork).toBe(true)
    expect(r.segment).toEqual({ start: iso(T0), end: iso(T0 + 25 * MIN) })
    expect(r.state).toEqual({ ...INITIAL_TIMER, phase: 'shortBreak', worksDone: 1 })
  })

  it('決めた回数の作業を終えると長休憩になり、長休憩のあとは周を数え直す', () => {
    expect(nextPhase('work', 0, settings)).toEqual({ phase: 'shortBreak', worksDone: 1 })
    expect(nextPhase('shortBreak', 1, settings)).toEqual({ phase: 'work', worksDone: 1 })
    expect(nextPhase('work', 2, settings)).toEqual({ phase: 'longBreak', worksDone: 3 })
    expect(nextPhase('longBreak', 3, settings)).toEqual({ phase: 'work', worksDone: 0 })
    // 1回ごとに長休憩
    expect(nextPhase('work', 0, { ...settings, longBreakEvery: 1 }).phase).toBe('longBreak')
  })

  it('一周を通して動かすと、作業・小休憩・作業・小休憩・作業・長休憩の順になる', () => {
    let state = INITIAL_TIMER
    let now = T0
    const phases: string[] = []
    for (let i = 0; i < 7; i++) {
      phases.push(state.phase)
      state = start(state, settings, now)
      now = state.endsAt ?? now
      state = tick(state, settings, now).state
    }
    expect(phases).toEqual([
      'work',
      'shortBreak',
      'work',
      'shortBreak',
      'work',
      'longBreak',
      'work',
    ])
  })

  it('自動で次を始める設定なら、次のフェーズを終了予定時刻から動かす', () => {
    const auto = { ...settings, autoStartNext: true }
    const running = start(INITIAL_TIMER, auto, T0)
    const r = tick(running, auto, T0 + 26 * MIN)
    expect(r.state.status).toBe('running')
    expect(r.state.phase).toBe('shortBreak')
    expect(r.state.endsAt).toBe(T0 + 30 * MIN)
    const r2 = tick(r.state, auto, T0 + 30 * MIN)
    expect(r2.state.phase).toBe('work')
    expect(r2.state.segmentStart).toBe(iso(T0 + 30 * MIN))
  })
})

describe('スキップとリセット', () => {
  it('作業をスキップすると、それまでの区間を返し、終えた回数に数えて休憩へ進む（止まった状態）', () => {
    const running = start(INITIAL_TIMER, settings, T0)
    const r = skip(running, settings, T0 + 10 * MIN)
    expect(r.segment).toEqual({ start: iso(T0), end: iso(T0 + 10 * MIN) })
    expect(r.state).toEqual({ ...INITIAL_TIMER, phase: 'shortBreak', worksDone: 1 })
  })

  it('始める前の作業をスキップしても区間は返さない', () => {
    expect(skip(INITIAL_TIMER, settings, T0).segment).toBeNull()
  })

  it('リセットは最初の作業に戻し、動いていた作業区間を返す', () => {
    const state: TimerState = { ...INITIAL_TIMER, worksDone: 2 }
    const running = start(state, settings, T0)
    const r = reset(running, T0 + MIN)
    expect(r.state).toEqual(INITIAL_TIMER)
    expect(r.segment).toEqual({ start: iso(T0), end: iso(T0 + MIN) })
  })
})

describe('途中保存と復元', () => {
  it('動いている作業区間を、開始日時を変えずに今の時点まで返す', () => {
    const running = start(INITIAL_TIMER, settings, T0)
    expect(liveSegment(running, T0 + 3 * MIN)).toEqual({ start: iso(T0), end: iso(T0 + 3 * MIN) })
    expect(liveSegment(running, T0 + 99 * MIN)?.end).toBe(iso(T0 + 25 * MIN))
    expect(liveSegment(INITIAL_TIMER, T0)).toBeNull()
  })

  it('動いていた状態は、保存した時点の残り時間で一時停止として戻す', () => {
    const running = start({ ...INITIAL_TIMER, worksDone: 1 }, settings, T0)
    const restored = restoreTimer(JSON.parse(JSON.stringify(running)), 12 * MIN)
    expect(restored).toEqual({
      ...INITIAL_TIMER,
      phase: 'work',
      worksDone: 1,
      status: 'paused',
      remainingMs: 12 * MIN,
    })
  })

  it('一時停止はそのまま、壊れた値は最初の状態に戻す', () => {
    const paused = pause(start(INITIAL_TIMER, settings, T0), T0 + MIN).state
    expect(restoreTimer(paused, null)).toEqual({ ...paused, endsAt: null, segmentStart: null })
    expect(restoreTimer('x', null)).toEqual(INITIAL_TIMER)
    expect(restoreTimer({ phase: 'nap', worksDone: -1, status: 'running' }, null)).toEqual(
      INITIAL_TIMER,
    )
  })
})

describe('通知の文面', () => {
  it('終わったフェーズと次のフェーズを伝える', () => {
    expect(finishMessage('work', 'shortBreak', settings)).toEqual({
      title: '作業の時間が終わりました',
      body: '小休憩（5分）を始めましょう。',
    })
    expect(finishMessage('longBreak', 'work', { ...settings, autoStartNext: true }).body).toBe(
      '作業（25分）を始めました。',
    )
  })
})
