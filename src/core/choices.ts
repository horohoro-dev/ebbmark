/** 選択肢の並べ替えと採点 */
import { type Rng, shuffle } from './random'
import type { Question } from './types'

/**
 * 出題のたびに選択肢の表示順を決める。返り値は元の選択肢の番号（Choice.index）の並び。
 * 回答画面でも同じ並びを使う。
 */
export function shuffleChoiceOrder(question: Question, rng: Rng): number[] {
  return shuffle(
    question.choices.map((c) => c.index),
    rng,
  )
}

/**
 * 選んだ選択肢（元の番号の集合）を採点する。
 * 正解の集合と完全に一致したときだけ正解とする。表示順には依存しない。
 */
export function gradeChoices(question: Question, selected: readonly number[]): boolean {
  const picked = new Set(selected)
  if (question.kind === 'radio' && picked.size !== 1) return false
  const correct = new Set(question.choices.filter((c) => c.correct).map((c) => c.index))
  if (picked.size !== correct.size) return false
  for (const i of picked) if (!correct.has(i)) return false
  return true
}
