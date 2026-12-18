/**
 * ポモドーロタイマーの状態と、学習時間の保存を受け持つフック。
 * 画面を切り替えてもタイマーが止まらないよう、App で1つだけ使う。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Backend } from '../backend'
import {
  finishMessage,
  INITIAL_TIMER,
  liveSegment,
  nextPhase,
  type PomodoroSettings,
  pause as pauseTimer,
  reset as resetTimer,
  skip as skipTimer,
  start as startTimer,
  type TimerState,
  tick,
  type WorkSegment,
} from '../core/pomodoro'
import {
  addCompletedWork,
  emptyStudyTime,
  parseStudyTime,
  type StudyTimeData,
  serializeStudyTime,
  upsertSegment,
  withTimer,
} from '../core/studytime'

/** 動いている作業区間と残り時間を途中保存する間隔。アプリが落ちても、失うのは最大でこの時間だけ */
const CHECKPOINT_MS = 15_000
const TICK_MS = 250

export interface PomodoroHandle {
  ready: boolean
  timer: TimerState
  now: number
  studyTime: StudyTimeData
  /** 学習時間を読めなかったときの理由。この間は保存しない */
  loadError: string | null
  saveError: string | null
  start(): void
  pause(): void
  skip(): void
  reset(): void
}

export function usePomodoro(backend: Backend, settings: PomodoroSettings): PomodoroHandle {
  const [ready, setReady] = useState(false)
  const [timer, setTimer] = useState<TimerState>(INITIAL_TIMER)
  const [studyTime, setStudyTime] = useState<StudyTimeData>(emptyStudyTime())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const timerRef = useRef(timer)
  const dataRef = useRef(studyTime)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const canSaveRef = useRef(false)
  const saveChain = useRef<Promise<void>>(Promise.resolve())
  const lastCheckpoint = useRef(0)

  useEffect(() => {
    let cancelled = false
    backend
      .loadAppData('study_time')
      .then((json) => {
        if (cancelled) return
        const data = parseStudyTime(json)
        dataRef.current = data
        setStudyTime(data)
        const restored = data.timer ?? INITIAL_TIMER
        timerRef.current = restored
        setTimer(restored)
        canSaveRef.current = true
      })
      .catch((e) => {
        if (!cancelled) setLoadError(String(e instanceof Error ? e.message : e))
      })
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [backend])

  const save = useCallback(
    (data: StudyTimeData) => {
      dataRef.current = data
      setStudyTime(data)
      // 読み込めなかった場合は、既存のファイルを上書きしない
      if (!canSaveRef.current) return
      const text = serializeStudyTime(data)
      // 保存は順番に行い、古い内容が新しい内容を上書きしないようにする
      saveChain.current = saveChain.current
        .then(() => backend.saveAppData('study_time', text))
        .then(() => setSaveError(null))
        .catch((e) => setSaveError(`学習時間を保存できませんでした: ${String(e)}`))
    },
    [backend],
  )

  const scheduleNotification = useCallback(
    (state: TimerState, at: number) => {
      const s = settingsRef.current
      if (!s.notify || state.status !== 'running' || state.endsAt === null) {
        backend.cancelNotification().catch(() => {})
        return
      }
      const next = nextPhase(state.phase, state.worksDone, s).phase
      const { title, body } = finishMessage(state.phase, next, s)
      backend.scheduleNotification(state.endsAt - at, title, body).catch(() => {})
    },
    [backend],
  )

  /** タイマーの状態を変え、閉じた作業区間と一緒に保存する */
  const apply = useCallback(
    (next: TimerState, at: number, segment: WorkSegment | null, completedAt?: Date) => {
      let data = dataRef.current
      if (segment) data = upsertSegment(data, segment)
      if (completedAt) data = addCompletedWork(data, completedAt)
      data = withTimer(data, next, at)
      timerRef.current = next
      setTimer(next)
      lastCheckpoint.current = at
      save(data)
    },
    [save],
  )

  // 残り時間の表示、フェーズの終了、作業区間の途中保存
  useEffect(() => {
    if (!ready) return
    const id = setInterval(() => {
      const t = Date.now()
      // 表示は秒単位なので、秒が変わったときだけ描画し直す
      setNow((prev) => (Math.floor(prev / 1000) === Math.floor(t / 1000) ? prev : t))
      const current = timerRef.current
      const result = tick(current, settingsRef.current, t)
      if (result.finished) {
        const endedAt = current.endsAt ?? t
        apply(result.state, t, result.segment, result.completedWork ? new Date(endedAt) : undefined)
        // 終わったフェーズの通知は予約済み。自動で次を始めた場合は、次の終わりを予約する
        if (result.state.status === 'running') scheduleNotification(result.state, t)
        return
      }
      // 動いている間は、作業区間と残り時間を定期的に保存する（休憩中も残り時間を保存する）
      if (current.status === 'running' && t - lastCheckpoint.current >= CHECKPOINT_MS) {
        apply(current, t, liveSegment(current, t))
      }
    }, TICK_MS)
    return () => clearInterval(id)
  }, [ready, apply, scheduleNotification])

  // ウィンドウを閉じる前に、動いている作業区間を保存する（間に合わなくても途中保存がある）
  useEffect(() => {
    const flush = () => {
      const t = Date.now()
      if (timerRef.current.status === 'running') {
        apply(timerRef.current, t, liveSegment(timerRef.current, t))
      }
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
    }
  }, [apply])

  // 通知の設定を変えたら、動いているフェーズの予約をやり直す
  const notify = settings.notify
  useEffect(() => {
    if (!ready) return
    void notify
    scheduleNotification(timerRef.current, Date.now())
  }, [ready, notify, scheduleNotification])

  const start = useCallback(() => {
    const t = Date.now()
    const next = startTimer(timerRef.current, settingsRef.current, t)
    apply(next, t, null)
    setNow(t)
    if (settingsRef.current.notify) {
      backend
        .prepareNotifications()
        .catch(() => false)
        .finally(() => scheduleNotification(next, Date.now()))
    }
  }, [apply, backend, scheduleNotification])

  const pause = useCallback(() => {
    const t = Date.now()
    const r = pauseTimer(timerRef.current, t)
    apply(r.state, t, r.segment)
    backend.cancelNotification().catch(() => {})
  }, [apply, backend])

  const skip = useCallback(() => {
    const t = Date.now()
    const r = skipTimer(timerRef.current, settingsRef.current, t)
    apply(r.state, t, r.segment)
    backend.cancelNotification().catch(() => {})
  }, [apply, backend])

  const reset = useCallback(() => {
    const t = Date.now()
    const r = resetTimer(timerRef.current, t)
    apply(r.state, t, r.segment)
    backend.cancelNotification().catch(() => {})
  }, [apply, backend])

  return { ready, timer, now, studyTime, loadError, saveError, start, pause, skip, reset }
}
