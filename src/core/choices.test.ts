import { describe, expect, it } from 'vitest'
import { gradeChoices, shuffleChoiceOrder } from './choices'
import { seededRng } from './random'
import type { Question } from './types'

const question = (kind: Question['kind'], correct: number[], n = 4): Question => ({
  id: 'q',
  title: 't',
  kind,
  file: 'a.md',
  line: 1,
  prompt: 'p',
  choices: Array.from({ length: n }, (_, i) => ({
    index: i,
    markdown: `c${i}`,
    correct: correct.includes(i),
  })),
  answer: null,
  explanation: null,
})

describe('shuffleChoiceOrder', () => {
  it('すべての選択肢を1回ずつ含む並びを返す', () => {
    const order = shuffleChoiceOrder(question('radio', [0], 6), seededRng(1))
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('出題のたびに順序が変わる（多数回で全順列に近い分布になる）', () => {
    const q = question('radio', [0], 3)
    const rng = seededRng(42)
    const seen = new Map<string, number>()
    for (let i = 0; i < 6000; i++) {
      const key = shuffleChoiceOrder(q, rng).join('')
      seen.set(key, (seen.get(key) ?? 0) + 1)
    }
    expect(seen.size).toBe(6)
    for (const count of seen.values()) expect(count).toBeGreaterThan(800)
  })

  it('同じ乱数なら同じ順序になる（回答画面で同じ並びを再現できる）', () => {
    const q = question('checkbox', [0, 2], 5)
    expect(shuffleChoiceOrder(q, seededRng(7))).toEqual(shuffleChoiceOrder(q, seededRng(7)))
  })
})

describe('gradeChoices', () => {
  it('ラジオボタンは正解の1つを選んだときだけ正解', () => {
    const q = question('radio', [2])
    expect(gradeChoices(q, [2])).toBe(true)
    expect(gradeChoices(q, [1])).toBe(false)
    expect(gradeChoices(q, [])).toBe(false)
    expect(gradeChoices(q, [2, 1])).toBe(false)
  })

  it('チェックボックスは完全一致だけを正解とする', () => {
    const q = question('checkbox', [0, 2])
    expect(gradeChoices(q, [2, 0])).toBe(true)
    expect(gradeChoices(q, [0])).toBe(false)
    expect(gradeChoices(q, [0, 2, 3])).toBe(false)
    expect(gradeChoices(q, [])).toBe(false)
  })

  it('正解が1つのチェックボックスも完全一致で採点する', () => {
    const q = question('checkbox', [1])
    expect(gradeChoices(q, [1])).toBe(true)
    expect(gradeChoices(q, [1, 0])).toBe(false)
  })

  it('採点は表示順ではなく元の番号で行う', () => {
    const q = question('checkbox', [0, 3])
    const order = shuffleChoiceOrder(q, seededRng(3))
    const picked = order.filter((i) => i === 0 || i === 3)
    expect(gradeChoices(q, picked)).toBe(true)
  })
})
