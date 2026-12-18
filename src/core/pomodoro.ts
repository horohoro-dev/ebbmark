/**
 * ポモドーロタイマーの状態遷移。React と Tauri に依存しない純粋関数で、時刻（ミリ秒）は引数で受け取る。
 *
 * - 残り時間は終了予定時刻（endsAt）との差で数える。画面の更新が遅れても時間はずれない
 * - 学習時間として数えるのは、作業フェーズが動いていた区間（WorkSegment）だけ。一時停止中と休憩は数えない
 */

export type Phase = 'work' | 'shortBreak' | 'longBreak'
export type TimerStatus = 'idle' | 'running' | 'paused'

export interface PomodoroSettings {
  /** 作業1回の長さ（分） */
  workMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  /** 長休憩になるまでに必要な作業の回数 */
  longBreakEvery: number
  /** フェーズが終わったら次のフェーズを自動で始める */
  autoStartNext: boolean
  /** フェーズが終わったら OS の通知で知らせる */
  notify: boolean
}

export const DEFAULT_POMODORO: PomodoroSettings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoStartNext: false,
  notify: true,
}

export const MINUTES_MAX = 600
export const LONG_BREAK_EVERY_MAX = 99

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.floor(value)))
}

/** 保存値や入力値を、使える範囲の値に直す。分は 1〜600、回数は 1〜99 */
export function normalizePomodoro(raw: unknown): PomodoroSettings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_POMODORO
  return {
    workMinutes: clampInt(r.workMinutes, 1, MINUTES_MAX, d.workMinutes),
    shortBreakMinutes: clampInt(r.shortBreakMinutes, 1, MINUTES_MAX, d.shortBreakMinutes),
    longBreakMinutes: clampInt(r.longBreakMinutes, 1, MINUTES_MAX, d.longBreakMinutes),
    longBreakEvery: clampInt(r.longBreakEvery, 1, LONG_BREAK_EVERY_MAX, d.longBreakEvery),
    autoStartNext: typeof r.autoStartNext === 'boolean' ? r.autoStartNext : d.autoStartNext,
    notify: typeof r.notify === 'boolean' ? r.notify : d.notify,
  }
}

export interface TimerState {
  phase: Phase
  /** 今の周（長休憩まで）で終えた作業の回数 */
  worksDone: number
  status: TimerStatus
  /** 一時停止中の残り時間（ミリ秒）。idle では使わず、設定の長さを使う */
  remainingMs: number
  /** 動いている間の終了予定時刻（エポックミリ秒） */
  endsAt: number | null
  /** 動いている作業区間の開始日時（ISO 8601）。作業フェーズが動いている間だけ持つ */
  segmentStart: string | null
}

/** 学習時間として数える区間。作業フェーズが動いていた時間 */
export interface WorkSegment {
  start: string
  end: string
}

export const INITIAL_TIMER: TimerState = {
  phase: 'work',
  worksDone: 0,
  status: 'idle',
  remainingMs: 0,
  endsAt: null,
  segmentStart: null,
}

export function phaseMs(settings: PomodoroSettings, phase: Phase): number {
  const minutes =
    phase === 'work'
      ? settings.workMinutes
      : phase === 'shortBreak'
        ? settings.shortBreakMinutes
        : settings.longBreakMinutes
  return minutes * 60_000
}

export function remainingMs(state: TimerState, settings: PomodoroSettings, now: number): number {
  switch (state.status) {
    case 'idle':
      return phaseMs(settings, state.phase)
    case 'paused':
      return state.remainingMs
    case 'running':
      return Math.max(0, (state.endsAt ?? now) - now)
  }
}

/** 作業区間を閉じる。開始と終了が同じなら区間は作らない */
function closeSegment(state: TimerState, endMs: number): WorkSegment | null {
  if (state.segmentStart === null) return null
  const startMs = Date.parse(state.segmentStart)
  if (!(endMs > startMs)) return null
  return { start: state.segmentStart, end: new Date(endMs).toISOString() }
}

export function start(state: TimerState, settings: PomodoroSettings, now: number): TimerState {
  if (state.status === 'running') return state
  const remaining = remainingMs(state, settings, now)
  return {
    ...state,
    status: 'running',
    remainingMs: remaining,
    endsAt: now + remaining,
    segmentStart: state.phase === 'work' ? new Date(now).toISOString() : null,
  }
}

export interface Transition {
  state: TimerState
  /** 閉じた作業区間。学習時間に足す */
  segment: WorkSegment | null
}

export function pause(state: TimerState, now: number): Transition {
  if (state.status !== 'running' || state.endsAt === null) return { state, segment: null }
  const end = Math.min(now, state.endsAt)
  return {
    state: {
      ...state,
      status: 'paused',
      remainingMs: Math.max(0, state.endsAt - end),
      endsAt: null,
      segmentStart: null,
    },
    segment: closeSegment(state, end),
  }
}

export function nextPhase(
  phase: Phase,
  worksDone: number,
  settings: PomodoroSettings,
): { phase: Phase; worksDone: number } {
  if (phase === 'work') {
    const done = worksDone + 1
    return { phase: done >= settings.longBreakEvery ? 'longBreak' : 'shortBreak', worksDone: done }
  }
  // 長休憩のあとは新しい周を始める
  return { phase: 'work', worksDone: phase === 'longBreak' ? 0 : worksDone }
}

export interface Finish extends Transition {
  /** 終わったフェーズ。終わっていなければ null */
  finished: Phase | null
  /** 作業フェーズを最後まで終えたとき true（スキップは含めない） */
  completedWork: boolean
}

/**
 * 時間が来ていればフェーズを終えて次へ進める。作業区間は終了予定時刻で閉じる
 * （画面の更新が遅れても、終了予定時刻より後は学習時間に数えない）。
 * autoStartNext なら次のフェーズを終了予定時刻から動かす。
 */
export function tick(state: TimerState, settings: PomodoroSettings, now: number): Finish {
  if (state.status !== 'running' || state.endsAt === null || now < state.endsAt) {
    return { state, segment: null, finished: null, completedWork: false }
  }
  const endedAt = state.endsAt
  const segment = closeSegment(state, endedAt)
  const next = nextPhase(state.phase, state.worksDone, settings)
  const idle: TimerState = { ...INITIAL_TIMER, ...next }
  const nextState = settings.autoStartNext ? start(idle, settings, endedAt) : idle
  return {
    state: nextState,
    segment,
    finished: state.phase,
    completedWork: state.phase === 'work',
  }
}

/** 今のフェーズを途中で終えて次のフェーズへ進める（止まった状態にする）。作業のスキップも周の回数に数える */
export function skip(state: TimerState, settings: PomodoroSettings, now: number): Transition {
  const { segment } = pause(state, now)
  const next = nextPhase(state.phase, state.worksDone, settings)
  return { state: { ...INITIAL_TIMER, ...next }, segment }
}

/** 最初の作業フェーズに戻す */
export function reset(state: TimerState, now: number): Transition {
  const { segment } = pause(state, now)
  return { state: { ...INITIAL_TIMER }, segment }
}

/**
 * 動いている作業区間の、今の時点までの区間。保存のために定期的に呼ぶ。
 * 区間の開始日時は変えないので、保存側は同じ開始日時の区間を置き換える。
 */
export function liveSegment(state: TimerState, now: number): WorkSegment | null {
  if (state.status !== 'running' || state.endsAt === null) return null
  return closeSegment(state, Math.min(now, state.endsAt))
}

/**
 * 保存していた状態を、アプリの起動時に戻す。動いていた場合は一時停止にし、残り時間は保存した時点の値を使う。
 * 閉じていた間は作業していたか分からないため、学習時間にも残り時間にも数えない。
 */
export function restoreTimer(raw: unknown, savedRemainingMs: number | null): TimerState {
  if (typeof raw !== 'object' || raw === null) return { ...INITIAL_TIMER }
  const r = raw as Partial<TimerState>
  const phase: Phase =
    r.phase === 'work' || r.phase === 'shortBreak' || r.phase === 'longBreak' ? r.phase : 'work'
  const worksDone =
    typeof r.worksDone === 'number' && Number.isFinite(r.worksDone) && r.worksDone >= 0
      ? Math.floor(r.worksDone)
      : 0
  const base: TimerState = { ...INITIAL_TIMER, phase, worksDone }
  if (r.status === 'paused' && typeof r.remainingMs === 'number' && r.remainingMs > 0) {
    return { ...base, status: 'paused', remainingMs: r.remainingMs }
  }
  if (r.status === 'running' && savedRemainingMs !== null && savedRemainingMs > 0) {
    return { ...base, status: 'paused', remainingMs: savedRemainingMs }
  }
  return base
}

export const PHASE_LABEL: Record<Phase, string> = {
  work: '作業',
  shortBreak: '小休憩',
  longBreak: '長休憩',
}

/** フェーズが終わったときの通知の文面 */
export function finishMessage(
  finished: Phase,
  next: Phase,
  settings: PomodoroSettings,
): { title: string; body: string } {
  const minutes = phaseMs(settings, next) / 60_000
  const title = finished === 'work' ? '作業の時間が終わりました' : '休憩の時間が終わりました'
  const body = settings.autoStartNext
    ? `${PHASE_LABEL[next]}（${minutes}分）を始めました。`
    : `${PHASE_LABEL[next]}（${minutes}分）を始めましょう。`
  return { title, body }
}
