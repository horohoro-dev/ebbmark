/** サマリーの集計。履歴を読むだけで、変更はしない */
import type { HistoryData, ReviewEntry } from './history'
import { stripRuby } from './ruby'
import type { ExcludedQuestion, Question } from './types'

/** 問題の状態。valid: 出題できる、excluded: 不備で除外中、missing: ワークスペースに見つからない */
export type RowStatus = 'valid' | 'excluded' | 'missing'

export interface QuestionRow {
  id: string
  title: string | null
  file: string | null
  line: number | null
  status: RowStatus
  question: Question | null
  answered: number
  correct: number
  incorrect: number
  /** 正解率（0〜1）。回答がなければ null */
  rate: number | null
  lastAnsweredAt: Date | null
  /** 次回の出題日時。未回答なら null */
  dueAt: Date | null
  /** 今日は出さない（保留中） */
  snoozed: boolean
  reviews: ReviewEntry[]
}

export interface Totals {
  /** 出題できる問題の数 */
  questions: number
  answered: number
  correct: number
  incorrect: number
  rate: number | null
}

export function buildRows(
  questions: readonly Question[],
  excluded: readonly ExcludedQuestion[],
  history: HistoryData,
  /** 今日は出さない問題の ID */
  snoozed: ReadonlySet<string> = new Set(),
): QuestionRow[] {
  const rows: QuestionRow[] = []
  const seen = new Set<string>()
  const make = (
    id: string,
    base: Pick<QuestionRow, 'title' | 'file' | 'line' | 'status' | 'question'>,
  ): QuestionRow => {
    const h = history.cards[id]
    const reviews = h?.reviews ?? []
    const correct = reviews.filter((r) => r.correct).length
    const last = reviews[reviews.length - 1]
    return {
      id,
      ...base,
      answered: reviews.length,
      correct,
      incorrect: reviews.length - correct,
      rate: reviews.length > 0 ? correct / reviews.length : null,
      lastAnsweredAt: last ? new Date(last.at) : null,
      dueAt: h && reviews.length > 0 ? new Date(h.card.dueAt) : null,
      snoozed: snoozed.has(id),
      reviews,
    }
  }
  for (const q of questions) {
    seen.add(q.id)
    rows.push(
      make(q.id, { title: q.title, file: q.file, line: q.line, status: 'valid', question: q }),
    )
  }
  // 除外中の問題は、履歴があるものだけ表に出す（除外の理由は除外一覧で見る）
  for (const e of excluded) {
    if (e.id === null || seen.has(e.id) || !history.cards[e.id]) continue
    seen.add(e.id)
    rows.push(
      make(e.id, {
        title: e.title,
        file: e.file,
        line: e.line,
        status: 'excluded',
        question: null,
      }),
    )
  }
  for (const id of Object.keys(history.cards)) {
    if (seen.has(id)) continue
    rows.push(make(id, { title: null, file: null, line: null, status: 'missing', question: null }))
  }
  return rows
}

export function totals(rows: readonly QuestionRow[]): Totals {
  let answered = 0
  let correct = 0
  for (const r of rows) {
    answered += r.answered
    correct += r.correct
  }
  return {
    questions: rows.filter((r) => r.status === 'valid').length,
    answered,
    correct,
    incorrect: answered - correct,
    rate: answered > 0 ? correct / answered : null,
  }
}

export type SortKey =
  'id' | 'title' | 'answered' | 'correct' | 'incorrect' | 'rate' | 'dueAt' | 'lastAnsweredAt'

export interface RowFilter {
  /** ID・タイトル・ファイル名の部分一致（大文字小文字を区別しない） */
  text?: string
  status?: 'all' | 'unanswered' | 'due' | 'answered' | 'snoozed' | 'excluded' | 'missing'
  /** 正解率がこの値以下（0〜1）の問題だけ。未回答は含めない */
  maxRate?: number | null
}

export function filterRows(
  rows: readonly QuestionRow[],
  filter: RowFilter,
  now: Date,
): QuestionRow[] {
  const text = filter.text?.trim().toLowerCase() ?? ''
  return rows.filter((r) => {
    if (text) {
      const hay = `${r.id} ${r.title ?? ''} ${r.file ?? ''}`.toLowerCase()
      if (!hay.includes(text)) return false
    }
    switch (filter.status ?? 'all') {
      case 'unanswered':
        if (r.answered > 0) return false
        break
      case 'due':
        if (r.status !== 'valid' || !r.dueAt || r.dueAt > now) return false
        break
      case 'answered':
        if (r.answered === 0) return false
        break
      case 'snoozed':
        if (!r.snoozed) return false
        break
      case 'excluded':
        if (r.status !== 'excluded') return false
        break
      case 'missing':
        if (r.status !== 'missing') return false
        break
    }
    if (filter.maxRate !== undefined && filter.maxRate !== null) {
      if (r.rate === null || r.rate > filter.maxRate) return false
    }
    return true
  })
}

/** 並べ替え。値がない行（未回答の正解率など）は、昇順・降順のどちらでも末尾に置く */
export function sortRows(
  rows: readonly QuestionRow[],
  key: SortKey,
  ascending: boolean,
): QuestionRow[] {
  const value = (r: QuestionRow): string | number | null => {
    switch (key) {
      case 'id':
        return r.id
      case 'title':
        return r.title === null ? null : stripRuby(r.title)
      case 'answered':
        return r.answered
      case 'correct':
        return r.correct
      case 'incorrect':
        return r.incorrect
      case 'rate':
        return r.rate
      case 'dueAt':
        return r.dueAt ? r.dueAt.getTime() : null
      case 'lastAnsweredAt':
        return r.lastAnsweredAt ? r.lastAnsweredAt.getTime() : null
    }
  }
  return [...rows].sort((a, b) => {
    const va = value(a)
    const vb = value(b)
    if (va === null && vb === null) return a.id.localeCompare(b.id)
    if (va === null) return 1
    if (vb === null) return -1
    const c =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), 'ja')
    if (c === 0) return a.id.localeCompare(b.id)
    return ascending ? c : -c
  })
}
