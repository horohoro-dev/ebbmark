/** 学習カレンダー。日ごとの学習時間と、解いた問題・正解率を表示する。記録は読むだけで変更しない */
import { useMemo, useState } from 'react'
import { dailyReviews, monthGrid, sumMonth } from '../core/calendar'
import type { HistoryData } from '../core/history'
import type { QuestionRow } from '../core/stats'
import {
  dailyCompletedWorks,
  dailyStudyMs,
  dayKey,
  parseDayKey,
  type StudyTimeData,
  segmentsOn,
} from '../core/studytime'
import { formatDuration, formatRate, formatTime } from './format'
import { RubyText } from './ruby'

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']
const dateLabel = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
})

/** 色の濃さの段階（学習時間）。0 は記録なし */
function level(ms: number): number {
  const minutes = ms / 60_000
  if (minutes <= 0) return 0
  if (minutes < 30) return 1
  if (minutes < 60) return 2
  if (minutes < 120) return 3
  return 4
}

export function Calendar({
  studyTime,
  history,
  rows,
  onOpen,
}: {
  studyTime: StudyTimeData
  history: HistoryData
  rows: QuestionRow[]
  onOpen: (id: string) => void
}) {
  const today = dayKey(new Date())
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() }
  })
  const [selected, setSelected] = useState(today)

  const studyMs = useMemo(() => dailyStudyMs(studyTime.segments), [studyTime.segments])
  const works = useMemo(
    () => dailyCompletedWorks(studyTime.completedWorks),
    [studyTime.completedWorks],
  )
  const reviews = useMemo(() => dailyReviews(history), [history])
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows])
  const weeks = monthGrid(month.year, month.month)

  const monthMs = sumMonth(studyMs, month.year, month.month, (v) => v)
  const monthAnswered = sumMonth(reviews, month.year, month.month, (v) => v.answered)
  const monthCorrect = sumMonth(reviews, month.year, month.month, (v) => v.correct)
  const monthDays = new Set(
    [...studyMs.keys(), ...reviews.keys()].filter((k) =>
      k.startsWith(`${month.year}-${String(month.month + 1).padStart(2, '0')}-`),
    ),
  ).size

  const move = (delta: number) =>
    setMonth((m) => {
      const d = new Date(m.year, m.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })

  const day = reviews.get(selected)
  const dayMs = studyMs.get(selected) ?? 0
  const daySegments = segmentsOn(studyTime.segments, selected)

  return (
    <>
      <section className="panel">
        <div className="panel-title">
          <h2>
            {month.year}年{month.month + 1}月
          </h2>
          <div className="actions actions-left">
            <button type="button" className="btn btn-small" onClick={() => move(-1)}>
              前の月
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                const d = new Date()
                setMonth({ year: d.getFullYear(), month: d.getMonth() })
                setSelected(today)
              }}
            >
              今日
            </button>
            <button type="button" className="btn btn-small" onClick={() => move(1)}>
              次の月
            </button>
          </div>
        </div>

        <div className="stats">
          <Stat label="この月の学習時間" value={formatDuration(monthMs)} />
          <Stat label="学習した日" value={`${monthDays}日`} />
          <Stat label="回答数" value={String(monthAnswered)} />
          <Stat
            label="正解率"
            value={formatRate(monthAnswered > 0 ? monthCorrect / monthAnswered : null)}
          />
        </div>

        <table className="calendar">
          <thead>
            <tr>
              {WEEKDAYS.map((w, i) => (
                <th key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.find((k) => k !== null) ?? ''}>
                {week.map((key, i) => {
                  if (key === null) {
                    // biome-ignore lint/suspicious/noArrayIndexKey: 月の外の空きは位置で区別する
                    return <td key={`empty-${i}`} className="cal-empty" />
                  }
                  const ms = studyMs.get(key) ?? 0
                  const r = reviews.get(key)
                  return (
                    <td key={key}>
                      <button
                        type="button"
                        className={`cal-day cal-level-${level(ms)} ${key === selected ? 'cal-selected' : ''} ${key === today ? 'cal-today' : ''}`}
                        onClick={() => setSelected(key)}
                        aria-pressed={key === selected}
                        aria-label={`${dateLabel.format(parseDayKey(key))} 学習時間 ${formatDuration(ms)} 回答 ${r?.answered ?? 0}`}
                      >
                        <span className="cal-date">{parseDayKey(key).getDate()}</span>
                        {ms > 0 && <span className="cal-time">{formatDuration(ms)}</span>}
                        {r && (
                          <span className="cal-answers">
                            {r.answered}問 {formatRate(r.correct / r.answered)}
                          </span>
                        )}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">学習時間はポモドーロの作業の時間です。数字は回答の回数と正解率です。</p>
      </section>

      <section className="panel">
        <h2>{dateLabel.format(parseDayKey(selected))}</h2>
        <div className="stats">
          <Stat label="学習時間" value={formatDuration(dayMs)} />
          <Stat label="終えた作業" value={`${works.get(selected) ?? 0}回`} />
          <Stat label="解いた問題" value={`${day?.questions.length ?? 0}問`} />
          <Stat label="回答数" value={String(day?.answered ?? 0)} />
          <Stat
            label="正解率"
            value={formatRate(day && day.answered > 0 ? day.correct / day.answered : null)}
          />
        </div>

        {daySegments.length > 0 && (
          <>
            <h3>作業の記録</h3>
            <ul className="segments">
              {daySegments.map((s) => (
                <li key={s.start}>
                  {formatTime(new Date(s.start))}〜{formatTime(new Date(s.end))}
                  <span className="muted">
                    （{formatDuration(Date.parse(s.end) - Date.parse(s.start))}）
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3>解いた問題</h3>
        {day && day.questions.length > 0 ? (
          <div className="table-wrap">
            <table className="rows">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>タイトル</th>
                  <th className="num">回答数</th>
                  <th className="num">正解</th>
                  <th className="num">不正解</th>
                  <th className="num">正解率</th>
                </tr>
              </thead>
              <tbody>
                {day.questions.map((q) => {
                  const row = rowById.get(q.id)
                  return (
                    <tr key={q.id} className="row-link" onClick={() => onOpen(q.id)}>
                      <td className="mono">{q.id}</td>
                      <td className="cell-title">
                        {row?.title ? <RubyText text={row.title} /> : '—'}
                        {row?.status !== 'valid' && (
                          <span className="badge badge-muted">
                            {row?.status === 'excluded' ? '除外中' : '見つからない'}
                          </span>
                        )}
                      </td>
                      <td className="num">{q.answered}</td>
                      <td className="num ok">{q.correct}</td>
                      <td className="num ng">{q.answered - q.correct}</td>
                      <td className="num">{formatRate(q.correct / q.answered)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="hint">この日に解いた問題はありません。</p>
        )}
      </section>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}
