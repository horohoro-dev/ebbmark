/**
 * FSRS による復習間隔の計算（ts-fsrs の DefaultScheduler を使う）。
 *
 * ts-fsrs のカードは日付を Date で持つが、保存は JSON なので、ここで文字列との相互変換を行う。
 */
import { DefaultScheduler, type DefaultSchedulerCard, Rating } from 'ts-fsrs'

/** 評価。1: Again（もう一度）, 2: Hard（難しい）, 3: Good（普通）, 4: Easy（簡単） */
export type Grade = 1 | 2 | 3 | 4

export const GRADE = {
  again: Rating.Again as Grade,
  hard: Rating.Hard as Grade,
  good: Rating.Good as Grade,
  easy: Rating.Easy as Grade,
} as const

export const GRADE_LABELS: Record<Grade, string> = {
  1: 'もう一度',
  2: '難しい',
  3: '普通',
  4: '簡単',
}

/** JSON に保存する形のカード。日付は ISO 8601 の文字列 */
export type StoredCard = Omit<DefaultSchedulerCard, 'dueAt' | 'lastReviewAt'> & {
  dueAt: string
  lastReviewAt: string | null
}

export function toStored(card: DefaultSchedulerCard): StoredCard {
  return {
    ...card,
    dueAt: new Date(card.dueAt).toISOString(),
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt).toISOString() : null,
  }
}

export function fromStored(card: StoredCard): DefaultSchedulerCard {
  return {
    ...card,
    dueAt: new Date(card.dueAt),
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null,
  } as DefaultSchedulerCard
}

export interface Srs {
  /** カードを評価して、次の状態を返す。before が null なら新しいカードとして扱う */
  review(id: string, before: StoredCard | null, grade: Grade, now: Date): StoredCard
}

/**
 * 復習間隔の計算器を作る。
 * 間隔のばらつき（fuzz）は使わない。同じ評価で同じ間隔になり、テストと説明がしやすいため。
 */
export async function createSrs(): Promise<Srs> {
  const scheduler = await DefaultScheduler({ enableFuzz: false, desiredRetention: 0.9 })
  return {
    review(id, before, grade, now) {
      const card = before ? fromStored(before) : scheduler.newCard({ now, cardId: id })
      const result = scheduler.review({ card, grade, now })
      return toStored(result.card as DefaultSchedulerCard)
    },
  }
}
