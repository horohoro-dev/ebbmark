/**
 * 学習履歴（回答の記録と FSRS のカード状態）。
 *
 * - キーは問題の ID だけ。ファイルの移動や問題文の修正では履歴を失わない
 * - 読み込み結果に存在しない ID の履歴も削除しない
 * - 履歴を変えるのは回答を記録したときだけ（recordReview と amendLastReview）
 */
import type { Grade, Srs, StoredCard } from './srs'

export const HISTORY_VERSION = 1

export type AnswerMode = 'choice' | 'self'

export interface ReviewEntry {
  /** 回答した日時（ISO 8601） */
  at: string
  grade: Grade
  /** 正誤。選択問題は採点結果、1問1答は Again 以外を正解とする */
  correct: boolean
  mode: AnswerMode
  /** 選択問題で選んだ選択肢（元の番号） */
  selected?: number[]
  /** 回答前のカード状態。新しいカードなら null。評価の変更時にここから計算し直す */
  before: StoredCard | null
  /** 回答後の次回の出題日時（ISO 8601） */
  dueAt: string
}

export interface CardHistory {
  card: StoredCard
  reviews: ReviewEntry[]
}

export interface HistoryData {
  version: typeof HISTORY_VERSION
  cards: Record<string, CardHistory>
}

export class HistoryFormatError extends Error {}

export function emptyHistory(): HistoryData {
  return { version: HISTORY_VERSION, cards: {} }
}

/**
 * 保存されていた JSON を読む。古い版の形式はここで今の形式に移行する。
 * 読めない場合は例外を投げる。呼び出し側は、既存のファイルを空の履歴で上書きしないこと。
 */
export function parseHistory(json: string | null): HistoryData {
  if (json === null || json.trim() === '') return emptyHistory()
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch (e) {
    throw new HistoryFormatError(`学習履歴の JSON を読めません: ${(e as Error).message}`)
  }
  return migrateHistory(raw)
}

export function migrateHistory(raw: unknown): HistoryData {
  if (typeof raw !== 'object' || raw === null) {
    throw new HistoryFormatError('学習履歴の形式が不正です')
  }
  const version = (raw as { version?: unknown }).version
  // 形式を変えるときは、ここに古い版からの移行を足し、テストも書く
  if (version === HISTORY_VERSION) {
    const cards = (raw as { cards?: unknown }).cards
    if (typeof cards !== 'object' || cards === null || Array.isArray(cards)) {
      throw new HistoryFormatError('学習履歴の cards が不正です')
    }
    return { version: HISTORY_VERSION, cards: cards as Record<string, CardHistory> }
  }
  throw new HistoryFormatError(
    `学習履歴の版 ${String(version)} には対応していません（このアプリが読めるのは版 ${HISTORY_VERSION}）`,
  )
}

export function serializeHistory(history: HistoryData): string {
  return JSON.stringify(history, null, 2)
}

/** 回答を記録する。元の history は変えず、新しい history を返す */
export function recordReview(
  history: HistoryData,
  srs: Srs,
  input: {
    id: string
    grade: Grade
    correct: boolean
    mode: AnswerMode
    selected?: number[]
    now: Date
  },
): HistoryData {
  const prev = history.cards[input.id]
  const before = prev ? prev.card : null
  const card = srs.review(input.id, before, input.grade, input.now)
  const entry: ReviewEntry = {
    at: input.now.toISOString(),
    grade: input.grade,
    correct: input.correct,
    mode: input.mode,
    ...(input.selected ? { selected: [...input.selected] } : {}),
    before,
    dueAt: card.dueAt,
  }
  return {
    ...history,
    cards: {
      ...history.cards,
      [input.id]: { card, reviews: [...(prev?.reviews ?? []), entry] },
    },
  }
}

/**
 * 直前の記録の評価を変える（選択問題で正解したあとの Hard / Easy）。
 * 記録は追加せず、直前の記録を置き換える。カード状態は回答前の状態から、回答時と同じ日時で計算し直す。
 */
export function amendLastReview(
  history: HistoryData,
  srs: Srs,
  id: string,
  grade: Grade,
): HistoryData {
  const prev = history.cards[id]
  const last = prev?.reviews[prev.reviews.length - 1]
  if (!prev || !last) throw new Error(`変更できる記録がありません: ${id}`)
  const card = srs.review(id, last.before, grade, new Date(last.at))
  const entry: ReviewEntry = { ...last, grade, dueAt: card.dueAt }
  return {
    ...history,
    cards: {
      ...history.cards,
      [id]: { card, reviews: [...prev.reviews.slice(0, -1), entry] },
    },
  }
}
