/**
 * 学習時間の記録。ポモドーロの作業フェーズが動いていた区間だけを保存し、日ごとに集計する。
 * アプリのデータ領域の study_time.json に保存する。
 */
import { restoreTimer, type TimerState, type WorkSegment } from './pomodoro'

export const STUDY_TIME_VERSION = 1

export interface StudyTimeData {
  version: typeof STUDY_TIME_VERSION
  /** 作業区間。開始日時の順 */
  segments: WorkSegment[]
  /** 最後まで終えた作業フェーズの終了日時（ISO 8601）。スキップした作業は含めない */
  completedWorks: string[]
  /** タイマーの状態。次に起動したときに戻す */
  timer: TimerState | null
  /** timer を保存した時点の残り時間（ミリ秒）。動いていた状態から戻すときに使う */
  timerRemainingMs: number | null
}

export class StudyTimeFormatError extends Error {}

export function emptyStudyTime(): StudyTimeData {
  return {
    version: STUDY_TIME_VERSION,
    segments: [],
    completedWorks: [],
    timer: null,
    timerRemainingMs: null,
  }
}

const isIso = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

/**
 * 保存されていた JSON を読む。読めない場合は例外を投げる。
 * 呼び出し側は、既存のファイルを空の記録で上書きしないこと。
 */
export function parseStudyTime(json: string | null): StudyTimeData {
  if (json === null || json.trim() === '') return emptyStudyTime()
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch (e) {
    throw new StudyTimeFormatError(`学習時間の JSON を読めません: ${(e as Error).message}`)
  }
  if (typeof raw !== 'object' || raw === null) {
    throw new StudyTimeFormatError('学習時間の形式が不正です')
  }
  const r = raw as Record<string, unknown>
  // 形式を変えるときは、ここに古い版からの移行を足し、テストも書く
  if (r.version !== STUDY_TIME_VERSION) {
    throw new StudyTimeFormatError(
      `学習時間の版 ${String(r.version)} には対応していません（このアプリが読めるのは版 ${STUDY_TIME_VERSION}）`,
    )
  }
  if (!Array.isArray(r.segments)) throw new StudyTimeFormatError('学習時間の segments が不正です')
  const segments = r.segments.filter(
    (s): s is WorkSegment => typeof s === 'object' && s !== null && isIso(s.start) && isIso(s.end),
  )
  const completedWorks = Array.isArray(r.completedWorks) ? r.completedWorks.filter(isIso) : []
  const savedRemaining = typeof r.timerRemainingMs === 'number' ? r.timerRemainingMs : null
  return {
    version: STUDY_TIME_VERSION,
    segments: segments.map((s) => ({ start: s.start, end: s.end })),
    completedWorks,
    timer: r.timer ? restoreTimer(r.timer, savedRemaining) : null,
    timerRemainingMs: null,
  }
}

export function serializeStudyTime(data: StudyTimeData): string {
  return JSON.stringify(data, null, 2)
}

/** 区間を足す。同じ開始日時の区間があれば置き換える（動いている区間の途中保存のため） */
export function upsertSegment(data: StudyTimeData, segment: WorkSegment): StudyTimeData {
  const segments = [...data.segments]
  const i = segments.findIndex((s) => s.start === segment.start)
  if (i >= 0) segments[i] = segment
  else segments.push(segment)
  return { ...data, segments }
}

export function addCompletedWork(data: StudyTimeData, at: Date): StudyTimeData {
  return { ...data, completedWorks: [...data.completedWorks, at.toISOString()] }
}

/** タイマーの状態を記録に入れる。動いている場合は今の残り時間も入れる */
export function withTimer(data: StudyTimeData, timer: TimerState, now: number): StudyTimeData {
  const remaining =
    timer.status === 'running' && timer.endsAt !== null ? Math.max(0, timer.endsAt - now) : null
  return { ...data, timer, timerRemainingMs: remaining }
}

/** ローカル時刻での日付のキー（YYYY-MM-DD） */
export function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 日付のキーをローカル時刻のその日の 0 時に戻す */
export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

/** 日ごとの学習時間（ミリ秒）。日をまたぐ区間は、ローカル時刻の 0 時で分けて両方の日に数える */
export function dailyStudyMs(segments: readonly WorkSegment[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const s of segments) {
    let from = Date.parse(s.start)
    const to = Date.parse(s.end)
    while (from < to) {
      const d = new Date(from)
      const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
      const until = Math.min(to, nextMidnight)
      const key = dayKey(d)
      totals.set(key, (totals.get(key) ?? 0) + (until - from))
      from = until
    }
  }
  return totals
}

/** その日に重なる作業区間（日をまたぐ区間はその日の部分だけ） */
export function segmentsOn(segments: readonly WorkSegment[], key: string): WorkSegment[] {
  const dayStart = parseDayKey(key)
  const from = dayStart.getTime()
  const to = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1).getTime()
  const result: WorkSegment[] = []
  for (const s of segments) {
    const a = Math.max(from, Date.parse(s.start))
    const b = Math.min(to, Date.parse(s.end))
    if (a < b) result.push({ start: new Date(a).toISOString(), end: new Date(b).toISOString() })
  }
  return result.sort((x, y) => x.start.localeCompare(y.start))
}

/** 日ごとの、最後まで終えた作業フェーズの回数 */
export function dailyCompletedWorks(completedWorks: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const at of completedWorks) {
    const key = dayKey(new Date(at))
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}
