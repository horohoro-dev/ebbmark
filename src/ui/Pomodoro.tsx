/** ポモドーロタイマーの画面。タイマーは App の usePomodoro が持ち、画面を離れても動き続ける */
import { useEffect, useState } from 'react'
import {
  LONG_BREAK_EVERY_MAX,
  MINUTES_MAX,
  normalizePomodoro,
  PHASE_LABEL,
  type PomodoroSettings,
  remainingMs,
} from '../core/pomodoro'
import { dailyCompletedWorks, dailyStudyMs, dayKey } from '../core/studytime'
import { formatClock, formatDuration } from './format'
import type { PomodoroHandle } from './usePomodoro'

export function Pomodoro({
  pomodoro,
  settings,
  onChangeSettings,
}: {
  pomodoro: PomodoroHandle
  settings: PomodoroSettings
  onChangeSettings: (next: PomodoroSettings) => void
}) {
  const { timer, now, studyTime } = pomodoro
  const remaining = remainingMs(timer, settings, now)
  const today = dayKey(new Date(now))
  const todayMs = dailyStudyMs(studyTime.segments).get(today) ?? 0
  const todayWorks = dailyCompletedWorks(studyTime.completedWorks).get(today) ?? 0
  const update = (patch: Partial<PomodoroSettings>) =>
    onChangeSettings(normalizePomodoro({ ...settings, ...patch }))
  // 周の中で何回目の作業か（休憩中は直前に終えた作業の回数）
  const position =
    timer.phase === 'work'
      ? Math.min(timer.worksDone + 1, settings.longBreakEvery)
      : timer.worksDone

  return (
    <>
      <section className={`panel center timer timer-${timer.phase}`}>
        <div className="timer-phase">
          {PHASE_LABEL[timer.phase]}
          {timer.status === 'paused' && <span className="badge badge-muted">一時停止中</span>}
        </div>
        <div className="timer-clock" role="timer" aria-live="off">
          {formatClock(remaining)}
        </div>
        <div className="timer-cycle">
          {Array.from({ length: settings.longBreakEvery }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 位置そのものを表す点
              key={i}
              aria-hidden="true"
              className={`dot ${i < timer.worksDone ? 'dot-done' : ''} ${
                timer.phase === 'work' && i === timer.worksDone ? 'dot-current' : ''
              }`}
            />
          ))}
          <span className="hint">
            作業 {position} / {settings.longBreakEvery}
          </span>
        </div>
        <div className="actions">
          {timer.status === 'running' ? (
            <button type="button" className="btn btn-primary btn-large" onClick={pomodoro.pause}>
              一時停止
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-large"
              onClick={pomodoro.start}
              disabled={!pomodoro.ready}
            >
              {timer.status === 'paused' ? '再開' : '開始'}
            </button>
          )}
          <button type="button" className="btn" onClick={pomodoro.skip} disabled={!pomodoro.ready}>
            次へ進む
          </button>
          <button
            type="button"
            className="btn"
            onClick={pomodoro.reset}
            disabled={
              !pomodoro.ready ||
              (timer.status === 'idle' && timer.phase === 'work' && timer.worksDone === 0)
            }
          >
            リセット
          </button>
        </div>
        <div className="stats stats-inline">
          <div className="stat">
            <div className="stat-value">{formatDuration(todayMs)}</div>
            <div className="stat-label">今日の学習時間</div>
          </div>
          <div className="stat">
            <div className="stat-value">{todayWorks}</div>
            <div className="stat-label">今日終えた作業</div>
          </div>
        </div>
        <p className="hint">
          学習時間には、作業の時間が動いていた間だけを数えます。一時停止中と休憩は数えません。
        </p>
      </section>

      <section className="panel">
        <h2>タイマーの設定</h2>
        <NumberField
          label="作業の時間（分）"
          value={settings.workMinutes}
          min={1}
          max={MINUTES_MAX}
          onCommit={(v) => update({ workMinutes: v })}
        />
        <NumberField
          label="小休憩の時間（分）"
          value={settings.shortBreakMinutes}
          min={1}
          max={MINUTES_MAX}
          onCommit={(v) => update({ shortBreakMinutes: v })}
        />
        <NumberField
          label="長休憩までの作業の回数"
          value={settings.longBreakEvery}
          min={1}
          max={LONG_BREAK_EVERY_MAX}
          onCommit={(v) => update({ longBreakEvery: v })}
        />
        <NumberField
          label="長休憩の時間（分）"
          value={settings.longBreakMinutes}
          min={1}
          max={MINUTES_MAX}
          onCommit={(v) => update({ longBreakMinutes: v })}
        />
        <label className="field">
          <span>時間が終わったら通知で知らせる</span>
          <input
            type="checkbox"
            className="checkbox"
            checked={settings.notify}
            onChange={(e) => update({ notify: e.target.checked })}
          />
        </label>
        <label className="field">
          <span>次の作業・休憩を自動で始める</span>
          <input
            type="checkbox"
            className="checkbox"
            checked={settings.autoStartNext}
            onChange={(e) => update({ autoStartNext: e.target.checked })}
          />
        </label>
        <p className="hint">
          時間の変更は、次に始める作業・休憩から使います。一時停止中の残り時間は変わりません。
        </p>
      </section>
    </>
  )
}

/** 数値の入力欄。入力中は空欄も許し、確定（フォーカスを外す・Enter）したときに範囲へ丸めて反映する */
function NumberField({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string
  value: number
  min: number
  max: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => {
    const n = Number(draft)
    if (draft.trim() === '' || !Number.isFinite(n)) {
      setDraft(String(value))
      return
    }
    const clamped = Math.min(max, Math.max(min, Math.floor(n)))
    setDraft(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
    </label>
  )
}
