/**
 * 出題と回答の画面。
 * - 選択問題: 回答した時点で、正解なら Good、不正解なら Again として記録する。
 *   正解したときは、次へ進む前に限り「難しかった」（Hard）「簡単だった」（Easy）へ変更できる
 * - 1問1答: 答えを見たあとに4つの評価から選んだ時点で記録し、次の問題へ進む。
 *   評価を選ぶ前なら、答えをいったん隠して、もう一度見られる（声に出して言えるかの確認用）
 * - 「今日はもう出さない」: その問題を翌日まで出題から外し、次の問題へ進む。
 *   まだ記録していない回答は記録しない。学習履歴と次回の出題日は変えない
 */
import { useCallback, useEffect, useState } from 'react'
import { gradeChoices, shuffleChoiceOrder } from '../core/choices'
import type { AnswerMode, HistoryData } from '../core/history'
import { pickNext, queueStatus } from '../core/queue'
import { defaultRng } from '../core/random'
import { GRADE, GRADE_LABELS, type Grade } from '../core/srs'
import type { Question } from '../core/types'
import { formatDateTime, formatRelative } from './format'
import { Markdown } from './Markdown'
import { QuestionHeader } from './QuestionHeader'

export interface RecordInput {
  id: string
  grade: Grade
  correct: boolean
  mode: AnswerMode
  selected?: number[]
}

interface Current {
  question: Question
  reason: 'due' | 'new'
  /** 表示する選択肢の順（元の番号）。回答画面でも同じ順を使う */
  order: number[]
}

type Phase =
  | { name: 'asking'; selected: number[] }
  | { name: 'revealed'; hidden: boolean }
  | { name: 'answered'; selected: number[]; correct: boolean; grade: Grade }

export function Study({
  questions,
  history,
  newPerDay,
  snoozed,
  onSnooze,
  canRecord,
  onRecord,
  onAmend,
  onExit,
}: {
  questions: Question[]
  history: HistoryData
  newPerDay: number
  /** 今日は出さない問題の ID */
  snoozed: ReadonlySet<string>
  /** 今日は出さない問題に加え、更新後の保留中の ID を返す */
  onSnooze: (id: string) => ReadonlySet<string>
  canRecord: boolean
  /** 記録して、更新後の履歴を返す。記録できなければ null */
  onRecord: (input: RecordInput) => HistoryData | null
  onAmend: (id: string, grade: Grade) => void
  onExit: () => void
}) {
  const [current, setCurrent] = useState<Current | null>(null)
  const [phase, setPhase] = useState<Phase>({ name: 'asking', selected: [] })
  const [finished, setFinished] = useState<{ nextDueAt: Date | null } | null>(null)
  const [started, setStarted] = useState(false)

  const next = useCallback(
    (avoidId?: string, latest?: HistoryData, latestSnoozed?: ReadonlySet<string>) => {
      const pick = pickNext(
        questions,
        latest ?? history,
        new Date(),
        newPerDay,
        defaultRng,
        avoidId,
        latestSnoozed ?? snoozed,
      )
      if (pick.question === null) {
        setCurrent(null)
        setFinished({ nextDueAt: pick.nextDueAt })
        return
      }
      setFinished(null)
      setCurrent({
        question: pick.question,
        reason: pick.reason,
        order: shuffleChoiceOrder(pick.question, defaultRng),
      })
      setPhase({ name: 'asking', selected: [] })
    },
    [questions, history, newPerDay, snoozed],
  )

  // 最初の1問を選ぶ（以降は「次へ」で選ぶ）
  useEffect(() => {
    if (!started) {
      setStarted(true)
      next()
    }
  }, [started, next])

  const status = queueStatus(questions, history, new Date(), newPerDay, snoozed)
  const counter = (
    <div className="study-counter">
      復習 {status.due.length} 問 / 新しい問題 あと {status.newRemaining} 問
      {status.snoozed > 0 && ` / 今日は出さない ${status.snoozed} 問`}
    </div>
  )

  if (!current) {
    return (
      <section className="panel center">
        {counter}
        <h2>{finished ? '今出せる問題はありません' : '問題を選んでいます…'}</h2>
        {finished && (
          <>
            <p>
              {finished.nextDueAt
                ? `次の復習は ${formatDateTime(finished.nextDueAt)}（${formatRelative(finished.nextDueAt, new Date())}）です。`
                : '期限が来る予定の問題はありません。'}
            </p>
            <div className="actions">
              <button type="button" className="btn" onClick={() => next()}>
                もう一度確認する
              </button>
              <button type="button" className="btn btn-primary" onClick={onExit}>
                ホームへ戻る
              </button>
            </div>
          </>
        )}
      </section>
    )
  }

  const q = current.question
  const record = (input: Omit<RecordInput, 'id'>): HistoryData | null => {
    if (!canRecord) return null
    return onRecord({ id: q.id, ...input })
  }

  return (
    <section className="panel study">
      {counter}
      <QuestionHeader
        id={q.id}
        title={q.title}
        file={q.file}
        line={q.line}
        badge={current.reason === 'due' ? '復習' : '新しい問題'}
      />
      <div className="actions actions-left snooze-bar">
        <button
          type="button"
          className="btn btn-small"
          title="この問題を明日まで出しません。学習履歴と次回の出題日は変わりません。サマリーから解除できます"
          onClick={() => next(q.id, undefined, onSnooze(q.id))}
        >
          今日はもう出さない
        </button>
      </div>
      <Markdown source={q.prompt} file={q.file} />

      {q.kind === 'self' ? (
        <SelfAnswer
          question={q}
          phase={phase}
          canRecord={canRecord}
          onReveal={() => setPhase({ name: 'revealed', hidden: false })}
          onToggleHidden={() =>
            setPhase((p) => (p.name === 'revealed' ? { ...p, hidden: !p.hidden } : p))
          }
          onGrade={(grade) => {
            const updated = record({ grade, correct: grade !== GRADE.again, mode: 'self' })
            next(q.id, updated ?? undefined)
          }}
        />
      ) : (
        <ChoiceAnswer
          question={q}
          order={current.order}
          phase={phase}
          canRecord={canRecord}
          history={history}
          onToggle={(index) => {
            if (phase.name !== 'asking') return
            const selected =
              q.kind === 'radio'
                ? [index]
                : phase.selected.includes(index)
                  ? phase.selected.filter((i) => i !== index)
                  : [...phase.selected, index]
            setPhase({ name: 'asking', selected })
          }}
          onSubmit={() => {
            if (phase.name !== 'asking') return
            const correct = gradeChoices(q, phase.selected)
            const grade = correct ? GRADE.good : GRADE.again
            record({
              grade,
              correct,
              mode: 'choice',
              selected: [...phase.selected].sort((a, b) => a - b),
            })
            setPhase({ name: 'answered', selected: phase.selected, correct, grade })
          }}
          onAmend={(grade) => {
            if (phase.name !== 'answered' || !phase.correct || !canRecord) return
            onAmend(q.id, grade)
            setPhase({ ...phase, grade })
          }}
          onNext={() => next(q.id)}
        />
      )}
    </section>
  )
}

function SelfAnswer({
  question,
  phase,
  canRecord,
  onReveal,
  onToggleHidden,
  onGrade,
}: {
  question: Question
  phase: Phase
  canRecord: boolean
  onReveal: () => void
  onToggleHidden: () => void
  onGrade: (grade: Grade) => void
}) {
  if (phase.name === 'asking') {
    return (
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={onReveal}>
          答えを見る
        </button>
      </div>
    )
  }
  const hidden = phase.name === 'revealed' && phase.hidden
  return (
    <>
      {hidden ? (
        <p className="hint">答えを隠しています。声に出して答えてから、もう一度確かめられます。</p>
      ) : (
        <>
          <div className="answer-block">
            <h3>答え</h3>
            <Markdown source={question.answer ?? ''} file={question.file} />
          </div>
          {question.explanation && (
            <div className="answer-block">
              <h3>解説</h3>
              <Markdown source={question.explanation} file={question.file} />
            </div>
          )}
        </>
      )}
      <div className="actions">
        <button type="button" className="btn" aria-pressed={hidden} onClick={onToggleHidden}>
          {hidden ? 'もう一度答えを見る' : '答えを隠す'}
        </button>
      </div>
      <p className="hint">
        思い出せたかどうかを選ぶと、次の問題へ進みます。「もう一度」は不正解として数えます。
      </p>
      <div className="actions grade-buttons">
        {([GRADE.again, GRADE.hard, GRADE.good, GRADE.easy] as const).map((g) => (
          <button
            key={g}
            type="button"
            className={`btn grade-${g}`}
            disabled={!canRecord}
            onClick={() => onGrade(g)}
          >
            {GRADE_LABELS[g]}
          </button>
        ))}
      </div>
    </>
  )
}

function ChoiceAnswer({
  question,
  order,
  phase,
  canRecord,
  history,
  onToggle,
  onSubmit,
  onAmend,
  onNext,
}: {
  question: Question
  order: number[]
  phase: Phase
  canRecord: boolean
  history: HistoryData
  onToggle: (index: number) => void
  onSubmit: () => void
  onAmend: (grade: Grade) => void
  onNext: () => void
}) {
  const answered = phase.name === 'answered'
  const selected = phase.name === 'asking' || phase.name === 'answered' ? phase.selected : []
  const inputType = question.kind === 'radio' ? 'radio' : 'checkbox'
  const dueAt = history.cards[question.id]?.card.dueAt

  return (
    <>
      <p className="hint">
        {question.kind === 'radio'
          ? '正しいものを1つ選んでください。'
          : '当てはまるものをすべて選んでください。'}
      </p>
      <ul className={`choices ${answered ? 'answered' : ''}`}>
        {order.map((index) => {
          const choice = question.choices[index]
          if (!choice) return null
          const isSelected = selected.includes(index)
          const cls = [
            'choice',
            isSelected ? 'selected' : '',
            answered && choice.correct ? 'is-correct' : '',
            answered && isSelected && !choice.correct ? 'is-wrong' : '',
          ].join(' ')
          return (
            <li key={index} className={cls}>
              <label>
                <input
                  type={inputType}
                  name={`choice-${question.id}`}
                  checked={isSelected}
                  disabled={answered}
                  onChange={() => onToggle(index)}
                />
                <Markdown source={choice.markdown} file={question.file} inline />
              </label>
              {answered && (
                <span className="choice-marks">
                  {choice.correct && <span className="mark mark-correct">正解</span>}
                  {isSelected && <span className="mark mark-mine">あなたの選択</span>}
                </span>
              )}
            </li>
          )
        })}
      </ul>

      {phase.name !== 'answered' ? (
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={selected.length === 0 || !canRecord}
            onClick={onSubmit}
          >
            回答する
          </button>
        </div>
      ) : (
        <>
          <div className={`result ${phase.correct ? 'result-correct' : 'result-wrong'}`}>
            {phase.correct ? '正解' : '不正解'}
            <span className="result-sub">
              記録: {GRADE_LABELS[phase.grade]}
              {dueAt &&
                ` ・ 次回 ${formatDateTime(new Date(dueAt))}（${formatRelative(new Date(dueAt), new Date())}）`}
            </span>
          </div>
          {question.explanation && (
            <div className="answer-block">
              <h3>解説</h3>
              <Markdown source={question.explanation} file={question.file} />
            </div>
          )}
          <div className="actions">
            {phase.correct && (
              <fieldset className="amend" aria-label="評価の変更">
                <span className="hint">手応えを変える:</span>
                {([GRADE.hard, GRADE.good, GRADE.easy] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`btn btn-small ${phase.grade === g ? 'btn-active' : ''}`}
                    aria-pressed={phase.grade === g}
                    onClick={() => onAmend(g)}
                  >
                    {g === GRADE.hard ? '難しかった' : g === GRADE.easy ? '簡単だった' : '普通'}
                  </button>
                ))}
              </fieldset>
            )}
            <button type="button" className="btn btn-primary" onClick={onNext}>
              次へ
            </button>
          </div>
        </>
      )}
    </>
  )
}
