import { beforeAll, describe, expect, it } from 'vitest'
import { emptyHistory, recordReview } from './history'
import { exclusionLocator, questionLocator } from './locate'
import { createSrs, type Srs } from './srs'
import { buildRows, filterRows, sortRows, totals } from './stats'
import type { ExcludedQuestion, Question } from './types'

let srs: Srs
beforeAll(async () => {
  srs = await createSrs()
})

const q = (id: string): Question => ({
  id,
  title: `title ${id}`,
  kind: 'self',
  file: `dir/${id}.md`,
  line: 3,
  prompt: 'p',
  choices: [],
  answer: 'a',
  explanation: null,
})
const now = new Date('2026-03-10T00:00:00Z')

function setup() {
  let h = emptyHistory()
  const rec = (id: string, correct: boolean) =>
    (h = recordReview(h, srs, { id, grade: correct ? 3 : 1, correct, mode: 'self', now }))
  rec('a', true)
  rec('a', false)
  rec('a', true)
  rec('a', true) // 3/4
  rec('b', false) // 0/1
  rec('ex', true) // 除外中
  rec('gone', true) // ワークスペースにない
  const excluded: ExcludedQuestion[] = [
    {
      file: 'x.md',
      line: 1,
      id: 'ex',
      title: 'ex',
      issues: [{ code: 'no_correct_choice', line: 4, message: 'm' }],
    },
    { file: 'x.md', line: 9, id: 'ex-nohistory', title: 't', issues: [] },
  ]
  const rows = buildRows([q('a'), q('b'), q('c')], excluded, h)
  return { h, rows }
}

describe('集計', () => {
  it('問題ごとの回答数・正解数・不正解数・正解率・次回の出題日', () => {
    const { rows, h } = setup()
    const a = rows.find((r) => r.id === 'a')
    expect(a).toMatchObject({ answered: 4, correct: 3, incorrect: 1, rate: 0.75, status: 'valid' })
    expect(a?.dueAt).toEqual(new Date(h.cards.a?.card.dueAt as string))
    expect(a?.reviews).toHaveLength(4)
    expect(rows.find((r) => r.id === 'c')).toMatchObject({ answered: 0, rate: null, dueAt: null })
  })

  it('除外中（履歴あり）とワークスペースにない ID も表に出す', () => {
    const { rows } = setup()
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      ['a', 'valid'],
      ['b', 'valid'],
      ['c', 'valid'],
      ['ex', 'excluded'],
      ['gone', 'missing'],
    ])
  })

  it('全体の集計', () => {
    const { rows } = setup()
    expect(totals(rows)).toEqual({
      questions: 3,
      answered: 7,
      correct: 5,
      incorrect: 2,
      rate: 5 / 7,
    })
  })

  it('正解率で並べ替え、未回答は末尾', () => {
    const { rows } = setup()
    expect(sortRows(rows, 'rate', true).map((r) => r.id)).toEqual(['b', 'a', 'ex', 'gone', 'c'])
    expect(sortRows(rows, 'rate', false).map((r) => r.id)).toEqual(['ex', 'gone', 'a', 'b', 'c'])
    expect(sortRows(rows, 'answered', false)[0]?.id).toBe('a')
  })

  it('タイトルは、ふりがなを除いた本文で並べ替える', () => {
    const titled = (id: string, title: string): Question => ({ ...q(id), title })
    const rows = buildRows(
      [titled('x', '{TCP|ティーシーピー}の特徴'), titled('y', 'DNSの役割')],
      [],
      emptyHistory(),
    )
    expect(sortRows(rows, 'title', true).map((r) => r.id)).toEqual(['y', 'x'])
  })

  it('文字列・状態・正解率で絞り込む', () => {
    const { rows } = setup()
    expect(filterRows(rows, { text: 'TITLE B' }, now).map((r) => r.id)).toEqual(['b'])
    expect(filterRows(rows, { status: 'unanswered' }, now).map((r) => r.id)).toEqual(['c'])
    expect(filterRows(rows, { status: 'missing' }, now).map((r) => r.id)).toEqual(['gone'])
    expect(filterRows(rows, { maxRate: 0.8 }, now).map((r) => r.id)).toEqual(['a', 'b'])
    expect(filterRows(rows, { status: 'due' }, new Date('2027-01-01')).map((r) => r.id)).toEqual([
      'a',
      'b',
    ])
  })

  it('今日は出さない問題に印を付け、その問題だけに絞り込める', () => {
    const rows = buildRows([q('a'), q('b')], [], emptyHistory(), new Set(['b']))
    expect(rows.map((r) => [r.id, r.snoozed])).toEqual([
      ['a', false],
      ['b', true],
    ])
    expect(filterRows(rows, { status: 'snoozed' }, now).map((r) => r.id)).toEqual(['b'])
  })

  it('集計は履歴を変更しない', () => {
    const { h } = setup()
    const before = JSON.stringify(h)
    const rows = buildRows([q('a')], [], h)
    sortRows(filterRows(rows, { text: 'a' }, now), 'rate', true)
    expect(JSON.stringify(h)).toBe(before)
  })
})

describe('コピー用の文字列', () => {
  it('ID・タイトル・ファイルの場所をまとめる', () => {
    expect(questionLocator(q('net-001'))).toBe(
      '問題 [net-001] title net-001\n場所: dir/net-001.md:3',
    )
  })
  it('除外の理由と行番号を含める', () => {
    const text = exclusionLocator({
      file: 'x.md',
      line: 1,
      id: 'ex',
      title: 'ex',
      issues: [{ code: 'no_correct_choice', line: 4, message: '正解の選択肢がありません' }],
    })
    expect(text).toContain('場所: x.md:1')
    expect(text).toContain('- no_correct_choice（x.md:4）: 正解の選択肢がありません')
  })
})
