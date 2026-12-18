import { beforeAll, describe, expect, it } from 'vitest'
import {
  amendLastReview,
  emptyHistory,
  type HistoryData,
  HistoryFormatError,
  parseHistory,
  recordReview,
  serializeHistory,
} from './history'
import { createSrs, GRADE, type Srs } from './srs'
import { buildWorkspace } from './workspace'

let srs: Srs
beforeAll(async () => {
  srs = await createSrs()
})

const now = new Date('2026-03-01T09:00:00.000Z')
const minutes = (from: string | Date, to: string | Date) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 60000
const days = (from: string | Date, to: string | Date) => minutes(from, to) / 1440

describe('復習間隔（FSRS）', () => {
  it('評価ごとに次回の出題日時が決まり、Again < Hard < Good < Easy の順に長くなる', () => {
    const due = ([GRADE.again, GRADE.hard, GRADE.good, GRADE.easy] as const).map((grade) => {
      const h = recordReview(emptyHistory(), srs, {
        id: 'q',
        grade,
        correct: grade !== 1,
        mode: 'self',
        now,
      })
      return h.cards.q?.card.dueAt as string
    })
    // Again は学習ステップ（1 分後）で、同じ日のうちにもう一度出る
    expect(minutes(now, due[0] as string)).toBe(1)
    expect(days(now, due[2] as string)).toBeGreaterThan(1)
    for (let i = 1; i < due.length; i++) {
      expect(new Date(due[i] as string).getTime()).toBeGreaterThan(
        new Date(due[i - 1] as string).getTime(),
      )
    }
  })

  it('同じ入力なら同じ間隔になる（ばらつきを使わない）', () => {
    const a = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'self',
      now,
    })
    const b = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'self',
      now,
    })
    expect(a.cards.q?.card.dueAt).toBe(b.cards.q?.card.dueAt)
  })

  it('正解を続けると間隔が伸びる', () => {
    let h = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'choice',
      now,
    })
    const first = h.cards.q?.card.dueAt as string
    h = recordReview(h, srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'choice',
      now: new Date(first),
    })
    const second = h.cards.q?.card.dueAt as string
    expect(days(first, second)).toBeGreaterThan(days(now, first))
    expect(h.cards.q?.reviews).toHaveLength(2)
  })
})

describe('recordReview', () => {
  it('回答の記録に日時・評価・正誤・選択・回答前の状態を残す', () => {
    const h = recordReview(emptyHistory(), srs, {
      id: 'net-001',
      grade: GRADE.again,
      correct: false,
      mode: 'choice',
      selected: [1, 2],
      now,
    })
    const r = h.cards['net-001']?.reviews[0]
    expect(r).toMatchObject({
      at: now.toISOString(),
      grade: 1,
      correct: false,
      mode: 'choice',
      selected: [1, 2],
      before: null,
    })
    expect(r?.dueAt).toBe(h.cards['net-001']?.card.dueAt)
  })

  it('元の履歴を変更しない', () => {
    const before = emptyHistory()
    recordReview(before, srs, { id: 'q', grade: 3, correct: true, mode: 'self', now })
    expect(before.cards).toEqual({})
  })
})

describe('amendLastReview（正解後の Hard / Easy への変更）', () => {
  it('記録を追加せず、直前の記録を置き換えて回答前の状態から計算し直す', () => {
    const good = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'choice',
      now,
    })
    const easy = amendLastReview(good, srs, 'q', GRADE.easy)
    const direct = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 4,
      correct: true,
      mode: 'choice',
      now,
    })
    expect(easy.cards.q?.reviews).toHaveLength(1)
    expect(easy.cards.q?.reviews[0]).toMatchObject({
      grade: 4,
      correct: true,
      at: now.toISOString(),
    })
    expect(easy.cards.q?.card).toEqual(direct.cards.q?.card)

    const hard = amendLastReview(easy, srs, 'q', GRADE.hard)
    const directHard = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 2,
      correct: true,
      mode: 'choice',
      now,
    })
    expect(hard.cards.q?.card).toEqual(directHard.cards.q?.card)
    expect(hard.cards.q?.reviews).toHaveLength(1)
  })

  it('2回目以降の回答でも、その回答の直前の状態から計算し直す', () => {
    let h = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'choice',
      now,
    })
    const t2 = new Date(h.cards.q?.card.dueAt as string)
    h = recordReview(h, srs, { id: 'q', grade: 3, correct: true, mode: 'choice', now: t2 })
    const amended = amendLastReview(h, srs, 'q', GRADE.easy)
    const base = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'choice',
      now,
    })
    const direct = recordReview(base, srs, {
      id: 'q',
      grade: 4,
      correct: true,
      mode: 'choice',
      now: t2,
    })
    expect(amended.cards.q?.card).toEqual(direct.cards.q?.card)
    expect(amended.cards.q?.reviews.map((r) => r.grade)).toEqual([3, 4])
  })
})

describe('履歴の保存と保持', () => {
  it('JSON に保存して読み戻すと同じ内容になり、読み戻したカードで続けて記録できる', () => {
    const h = recordReview(emptyHistory(), srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'self',
      now,
    })
    const loaded = parseHistory(serializeHistory(h))
    expect(loaded).toEqual(h)
    const next = recordReview(loaded, srs, {
      id: 'q',
      grade: 3,
      correct: true,
      mode: 'self',
      now: new Date(loaded.cards.q?.card.dueAt as string),
    })
    expect(next.cards.q?.reviews).toHaveLength(2)
  })

  it('空・未保存なら空の履歴', () => {
    expect(parseHistory(null)).toEqual(emptyHistory())
    expect(parseHistory('')).toEqual(emptyHistory())
  })

  it('壊れた JSON や未対応の版は例外にする（空の履歴で上書きしないため）', () => {
    expect(() => parseHistory('{broken')).toThrow(HistoryFormatError)
    expect(() => parseHistory('{"version":99,"cards":{}}')).toThrow(HistoryFormatError)
    expect(() => parseHistory('{"version":1,"cards":[]}')).toThrow(HistoryFormatError)
    expect(() => parseHistory('[]')).toThrow(HistoryFormatError)
  })

  it('問題のファイル移動・問題文の修正・消失・不正化でも履歴は ID に結び付いたまま残る', () => {
    const md = (body: string) => `## [keep-1] 保持\n${body}\n### 答え\nx\n`
    let h: HistoryData = recordReview(emptyHistory(), srs, {
      id: 'keep-1',
      grade: 3,
      correct: true,
      mode: 'self',
      now,
    })
    const saved = serializeHistory(h)

    // 1. ファイルを移動し問題文を直しても、同じ ID の問題として履歴が使われる
    const moved = buildWorkspace({
      root: '/ws',
      markdownFiles: [{ path: 'new/place.md', content: md('直した問題文') }],
      imageFiles: [],
      skippedFiles: [],
    })
    expect(moved.questions[0]?.id).toBe('keep-1')
    h = parseHistory(saved)
    expect(h.cards['keep-1']?.reviews).toHaveLength(1)

    // 2. 問題が消えても、不正になっても、履歴を読み書きする処理は該当 ID を消さない
    const gone = buildWorkspace({
      root: '/ws',
      markdownFiles: [],
      imageFiles: [],
      skippedFiles: [],
    })
    expect(gone.questions).toHaveLength(0)
    const other = recordReview(h, srs, {
      id: 'other-1',
      grade: 3,
      correct: true,
      mode: 'self',
      now,
    })
    expect(Object.keys(parseHistory(serializeHistory(other)).cards).sort()).toEqual([
      'keep-1',
      'other-1',
    ])
  })
})
