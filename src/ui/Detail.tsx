/** 問題の詳細（閲覧のみ）。ここでは履歴も次回の出題日も変えない。「今日は出さない」の切り替えだけできる */

import { GRADE_LABELS } from '../core/srs'
import type { QuestionRow } from '../core/stats'
import { formatDateTime, formatRate, formatRelative } from './format'
import { Markdown } from './Markdown'
import { QuestionHeader } from './QuestionHeader'

export function Detail({
  row,
  onBack,
  onSnooze,
  backLabel,
}: {
  row: QuestionRow
  onBack: () => void
  onSnooze: (on: boolean) => void
  backLabel: string
}) {
  const q = row.question
  const now = new Date()
  return (
    <section className="panel">
      <div className="actions actions-left">
        <button type="button" className="btn" onClick={onBack}>
          ← {backLabel}
        </button>
        <span className="hint">閲覧のみです。回答の記録と次回の出題日は変わりません。</span>
      </div>
      <QuestionHeader
        id={row.id}
        title={row.title}
        file={row.file}
        line={row.line}
        badge={row.snoozed ? '今日は出さない' : undefined}
      />
      {row.status === 'valid' && (
        <div className="actions actions-left">
          <button
            type="button"
            className="btn btn-small"
            aria-pressed={row.snoozed}
            onClick={() => onSnooze(!row.snoozed)}
          >
            {row.snoozed ? '「今日は出さない」を解除する' : '今日は出さない'}
          </button>
          <span className="hint">
            {row.snoozed
              ? '明日になると自動で出題に戻ります。'
              : '明日まで出題しません。学習履歴と次回の出題日は変わりません。'}
          </span>
        </div>
      )}
      <div className="stats">
        <div className="stat">
          <div className="stat-value">{row.answered}</div>
          <div className="stat-label">回答数</div>
        </div>
        <div className="stat">
          <div className="stat-value">{row.correct}</div>
          <div className="stat-label">正解</div>
        </div>
        <div className="stat">
          <div className="stat-value">{row.incorrect}</div>
          <div className="stat-label">不正解</div>
        </div>
        <div className="stat">
          <div className="stat-value">{formatRate(row.rate)}</div>
          <div className="stat-label">正解率</div>
        </div>
        <div className="stat">
          <div className="stat-value small">
            {row.answered > 0 ? formatDateTime(row.dueAt) : '未回答'}
          </div>
          <div className="stat-label">
            次回の出題 {row.answered > 0 ? `（${formatRelative(row.dueAt, now)}）` : ''}
          </div>
        </div>
      </div>

      {q ? (
        <div className="preview">
          <Markdown source={q.prompt} file={q.file} />
          {q.choices.length > 0 && (
            <ul className="choices answered">
              {q.choices.map((c) => (
                <li key={c.index} className={`choice ${c.correct ? 'is-correct' : ''}`}>
                  <span className="choice-static">
                    <Markdown source={c.markdown} file={q.file} inline />
                  </span>
                  {c.correct && <span className="mark mark-correct">正解</span>}
                </li>
              ))}
            </ul>
          )}
          {q.answer !== null && (
            <div className="answer-block">
              <h3>答え</h3>
              <Markdown source={q.answer} file={q.file} />
            </div>
          )}
          {q.explanation && (
            <div className="answer-block">
              <h3>解説</h3>
              <Markdown source={q.explanation} file={q.file} />
            </div>
          )}
        </div>
      ) : (
        <p className="notice">
          {row.status === 'excluded'
            ? 'この問題は今、不備があるため除外されています。理由は除外一覧で確認できます。履歴は残っています。'
            : 'この ID の問題は今ワークスペースに見つかりません。履歴は残っており、同じ ID の問題が戻れば引き継がれます。'}
        </p>
      )}

      <h3>回答履歴</h3>
      {row.reviews.length === 0 ? (
        <p className="hint">まだ回答していません。</p>
      ) : (
        <table className="rows">
          <thead>
            <tr>
              <th>回答日時</th>
              <th>結果</th>
              <th>評価</th>
              <th>形式</th>
              <th>次回の出題</th>
            </tr>
          </thead>
          <tbody>
            {[...row.reviews].reverse().map((r) => (
              <tr key={r.at}>
                <td>{formatDateTime(new Date(r.at))}</td>
                <td className={r.correct ? 'ok' : 'ng'}>{r.correct ? '正解' : '不正解'}</td>
                <td>{GRADE_LABELS[r.grade]}</td>
                <td>{r.mode === 'choice' ? '選択' : '自己採点'}</td>
                <td>{formatDateTime(new Date(r.dueAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
