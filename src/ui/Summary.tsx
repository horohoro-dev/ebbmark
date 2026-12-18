/** サマリー。全体と問題ごとの集計を表示する。履歴は読むだけで変更しない */
import { useMemo, useState } from 'react'
import { locationLabel, questionLocator } from '../core/locate'
import {
  filterRows,
  type QuestionRow,
  type RowFilter,
  type SortKey,
  sortRows,
  totals,
} from '../core/stats'
import { CopyButton } from './CopyButton'
import { formatDateTime, formatRate, formatRelative } from './format'
import { RubyText } from './ruby'

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'id', label: 'ID' },
  { key: 'title', label: 'タイトル' },
  { key: 'answered', label: '回答数' },
  { key: 'correct', label: '正解' },
  { key: 'incorrect', label: '不正解' },
  { key: 'rate', label: '正解率' },
  { key: 'lastAnsweredAt', label: '最終回答' },
  { key: 'dueAt', label: '次回の出題' },
]

const STATUS_LABEL: Record<QuestionRow['status'], string> = {
  valid: '',
  excluded: '除外中',
  missing: '見つからない',
}

export function Summary({
  rows,
  initialStatus,
  onOpen,
  onSnooze,
}: {
  rows: QuestionRow[]
  initialStatus?: RowFilter['status']
  onOpen: (id: string) => void
  /** 今日は出さない／その解除 */
  onSnooze: (id: string, on: boolean) => void
}) {
  const [filter, setFilter] = useState<RowFilter>({
    text: '',
    status: initialStatus ?? 'all',
    maxRate: null,
  })
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({
    key: 'id',
    ascending: true,
  })
  const now = new Date()
  const total = totals(rows)
  const visible = useMemo(
    () => sortRows(filterRows(rows, filter, new Date()), sort.key, sort.ascending),
    [rows, filter, sort],
  )

  return (
    <section className="panel">
      <h2>サマリー</h2>
      <div className="stats">
        <Stat label="問題数" value={String(total.questions)} />
        <Stat label="回答数" value={String(total.answered)} />
        <Stat label="正解" value={String(total.correct)} />
        <Stat label="不正解" value={String(total.incorrect)} />
        <Stat label="正解率" value={formatRate(total.rate)} />
      </div>

      <div className="filters">
        <input
          type="search"
          placeholder="ID・タイトル・ファイル名で絞り込む"
          value={filter.text}
          onChange={(e) => setFilter({ ...filter, text: e.target.value })}
        />
        <select
          value={filter.status}
          onChange={(e) => setFilter({ ...filter, status: e.target.value as RowFilter['status'] })}
          aria-label="状態"
        >
          <option value="all">すべて</option>
          <option value="due">期限が来た問題</option>
          <option value="answered">回答済み</option>
          <option value="unanswered">未回答</option>
          <option value="snoozed">今日は出さない</option>
          <option value="excluded">除外中（履歴あり）</option>
          <option value="missing">見つからない（履歴あり）</option>
        </select>
        <select
          value={
            filter.maxRate === null || filter.maxRate === undefined ? '' : String(filter.maxRate)
          }
          onChange={(e) =>
            setFilter({ ...filter, maxRate: e.target.value === '' ? null : Number(e.target.value) })
          }
          aria-label="正解率"
        >
          <option value="">正解率: すべて</option>
          <option value="0.5">正解率 50% 以下</option>
          <option value="0.7">正解率 70% 以下</option>
          <option value="0.9">正解率 90% 以下</option>
        </select>
        <span className="hint">{visible.length} 件</span>
      </div>

      <div className="table-wrap">
        <table className="rows">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key}>
                  <button
                    type="button"
                    className="th-sort"
                    onClick={() =>
                      setSort((s) => ({
                        key: c.key,
                        ascending: s.key === c.key ? !s.ascending : true,
                      }))
                    }
                  >
                    {c.label}
                    {sort.key === c.key ? (sort.ascending ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} onClick={() => onOpen(r.id)} className="row-link">
                <td className="mono">{r.id}</td>
                <td className="cell-title">
                  {r.title ? <RubyText text={r.title} /> : '—'}
                  {r.status !== 'valid' && (
                    <span className="badge badge-muted">{STATUS_LABEL[r.status]}</span>
                  )}
                  {r.snoozed && <span className="badge badge-snoozed">今日は出さない</span>}
                  <div className="mono small muted">
                    {r.file && r.line ? locationLabel(r.file, r.line) : '—'}
                  </div>
                </td>
                <td className="num">{r.answered}</td>
                <td className="num">{r.correct}</td>
                <td className="num">{r.incorrect}</td>
                <td className="num">{formatRate(r.rate)}</td>
                <td>{formatDateTime(r.lastAnsweredAt)}</td>
                <td title={formatDateTime(r.dueAt)}>
                  {r.answered > 0 ? formatRelative(r.dueAt, now) : '未回答'}
                </td>
                <td className="row-actions">
                  {r.status === 'valid' && (
                    <button
                      type="button"
                      className="btn btn-small"
                      aria-pressed={r.snoozed}
                      title={
                        r.snoozed
                          ? '今日も出題するように戻します'
                          : 'この問題を明日まで出しません。学習履歴と次回の出題日は変わりません'
                      }
                      onClick={(e) => {
                        e.stopPropagation()
                        onSnooze(r.id, !r.snoozed)
                      }}
                    >
                      {r.snoozed ? '解除' : '今日は出さない'}
                    </button>
                  )}
                  <CopyButton text={questionLocator(r)} label="コピー" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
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
