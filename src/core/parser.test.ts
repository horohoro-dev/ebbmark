import { describe, expect, it } from 'vitest'
import { parseMarkdownFile } from './parser'
import { buildWorkspace } from './workspace'

const codes = (q: { issues: { code: string }[] }) => q.issues.map((i) => i.code)

describe('parseMarkdownFile: 問題の区切り', () => {
  it('仕様の例を2問に分け、種類と内容を読み取る', () => {
    const md = [
      '## [net-001] TCPの特徴', // 1
      '', // 2
      'TCPの説明として正しいものをすべて選んでください。', // 3
      '![構成図](images/tcp.png)', // 4
      '', // 5
      '- [x] 到達確認を行う', // 6
      '- [ ] コネクションを確立しない', // 7
      '- [x] 順序制御を行う', // 8
      '', // 9
      '### 解説', // 10
      'TCPは到達確認と順序制御を行います。', // 11
      '', // 12
      '## [net-002] DNSの役割', // 13
      '', // 14
      'DNSの主な役割は何ですか。', // 15
      '', // 16
      '### 答え', // 17
      'ドメイン名とIPアドレスを対応付けることです。', // 18
    ].join('\n')
    const [a, b] = parseMarkdownFile('net/basics.md', md)
    expect(a).toMatchObject({
      id: 'net-001',
      title: 'TCPの特徴',
      kind: 'checkbox',
      file: 'net/basics.md',
      line: 1,
      prompt: 'TCPの説明として正しいものをすべて選んでください。\n![構成図](images/tcp.png)',
      answer: null,
      explanation: 'TCPは到達確認と順序制御を行います。',
      issues: [],
    })
    expect(a?.choices).toEqual([
      { index: 0, markdown: '到達確認を行う', correct: true },
      { index: 1, markdown: 'コネクションを確立しない', correct: false },
      { index: 2, markdown: '順序制御を行う', correct: true },
    ])
    expect(a?.images).toEqual([{ url: 'images/tcp.png', line: 4 }])
    expect(b).toMatchObject({
      id: 'net-002',
      title: 'DNSの役割',
      kind: 'self',
      line: 13,
      prompt: 'DNSの主な役割は何ですか。',
      answer: 'ドメイン名とIPアドレスを対応付けることです。',
      explanation: null,
      choices: [],
      issues: [],
    })
  })

  it('正解が1つならラジオボタン、type コメントがあればチェックボックス', () => {
    const md = `## [q-1] ラジオ
問題
- [x] A
- [ ] B

## [q-2] 明示チェックボックス
<!-- type: checkbox -->
問題
- [x] A
- [ ] B
`
    const [a, b] = parseMarkdownFile('a.md', md)
    expect(a?.kind).toBe('radio')
    expect(b?.kind).toBe('checkbox')
    expect(b?.issues).toEqual([])
  })

  it('コードブロック内の見出しと選択肢は区切りや選択肢として扱わない', () => {
    const md = `## [code-1] コード
次のコードの出力は？

\`\`\`markdown
## [fake-1] 偽の見出し
- [x] 偽の選択肢
\`\`\`

- [x] 何も出ない
- [ ] エラー
`
    const qs = parseMarkdownFile('a.md', md)
    expect(qs).toHaveLength(1)
    expect(qs[0]?.choices.map((c) => c.markdown)).toEqual(['何も出ない', 'エラー'])
    expect(qs[0]?.prompt).toContain('## [fake-1] 偽の見出し')
    expect(qs[0]?.issues).toEqual([])
  })

  it('最初の ## より前の内容と # 見出しの節は無視し、# 見出しで問題が終わる', () => {
    const md = `# ネットワーク

この章の説明。

## [n-1] 問1
問題
### 答え
答え1

# 第2章
章の説明は問1に含めない

## [n-2] 問2
問題
### 答え
答え2
`
    const qs = parseMarkdownFile('a.md', md)
    expect(qs.map((q) => q.id)).toEqual(['n-1', 'n-2'])
    expect(qs[0]?.answer).toBe('答え1')
  })

  it('本文中の ### 見出し（答え・解説以外）は問題文に含める', () => {
    const md = `## [h-1] 見出し入り
### 前提
条件文
### 答え
答え
### 解説
解説文
`
    const [q] = parseMarkdownFile('a.md', md)
    expect(q?.prompt).toBe('### 前提\n条件文')
    expect(q?.answer).toBe('答え')
    expect(q?.explanation).toBe('解説文')
  })

  it('解説を答えより先に書いても読める', () => {
    const md = `## [o-1] 順序
問題
### 解説
解説
### 答え
答え
`
    const [q] = parseMarkdownFile('a.md', md)
    expect(q?.answer).toBe('答え')
    expect(q?.explanation).toBe('解説')
    expect(q?.issues).toEqual([])
  })

  it('選択肢の書式（太字など）とリストの後の文を保持する', () => {
    const md = `## [f-1] 書式
問題
- [ ] **太字** の選択肢
- [X] \`code\` の選択肢

補足文
`
    const [q] = parseMarkdownFile('a.md', md)
    expect(q?.choices.map((c) => [c.markdown, c.correct])).toEqual([
      ['**太字** の選択肢', false],
      ['`code` の選択肢', true],
    ])
    expect(q?.prompt).toBe('問題\n\n補足文')
  })

  it('見出し末尾の # は除き、タイトル中の [ ] は保持する', () => {
    const [q] = parseMarkdownFile('a.md', '## [t-1] 配列 [0] の値 ##\n問題\n### 答え\nx\n')
    expect(q?.title).toBe('配列 [0] の値')
  })

  it('CRLF の改行でも読める', () => {
    const md = '## [crlf-1] 改行\r\n問題\r\n- [x] A\r\n- [ ] B\r\n'
    const [q] = parseMarkdownFile('a.md', md)
    expect(q?.issues).toEqual([])
    expect(q?.choices).toHaveLength(2)
  })
})

describe('parseMarkdownFile: docs/question-format.md に書いた書き方', () => {
  it('選択肢は * や + や番号付きのリストでも書ける', () => {
    for (const marker of ['*', '+', '1.']) {
      const [q] = parseMarkdownFile(
        'a.md',
        `## [m-1] 記号\n問題\n${marker} [x] A\n${marker} [ ] B\n`,
      )
      expect(q?.issues, marker).toEqual([])
      expect(q?.choices.map((c) => c.correct)).toEqual([true, false])
    }
  })

  it('~~~ のコードブロック内も区切りや選択肢として扱わない', () => {
    const qs = parseMarkdownFile(
      'a.md',
      '## [t-1] チルダ\n問題\n~~~\n## [x-1] 偽\n- [x] 偽\n~~~\n### 答え\nx\n',
    )
    expect(qs).toHaveLength(1)
    expect(qs[0]?.issues).toEqual([])
  })

  it('空白を含む画像パスは <> で囲める', () => {
    const ws = buildWorkspace({
      root: '/ws',
      markdownFiles: [
        {
          path: 'a.md',
          content: '## [s-1] 空白\n問題 ![図](<images/my figure.png>)\n### 答え\nx\n',
        },
      ],
      imageFiles: ['images/my figure.png'],
      skippedFiles: [],
    })
    expect(ws.excluded).toEqual([])
  })

  it('HTML コメントだけの問題文は空とみなす', () => {
    const [q] = parseMarkdownFile('a.md', '## [c-1] コメント\n<!-- メモ -->\n\n- [x] A\n- [ ] B\n')
    expect(q?.issues.map((i) => i.code)).toEqual(['missing_prompt'])
  })

  it('### 解説 が2つあれば除外する', () => {
    const [q] = parseMarkdownFile(
      'a.md',
      '## [e-1] 解説2つ\n問題\n### 答え\nx\n### 解説\na\n### 解説\nb\n',
    )
    expect(q?.issues.map((i) => i.code)).toEqual(['duplicate_section'])
  })
})

describe('parseMarkdownFile: 除外の判定', () => {
  const one = (md: string) => {
    const qs = parseMarkdownFile('bad.md', md)
    expect(qs).toHaveLength(1)
    return qs[0] as NonNullable<(typeof qs)[0]>
  }

  it('ID がない', () => {
    expect(codes(one('## タイトルだけ\n問題\n### 答え\nx\n'))).toEqual(['missing_id'])
    expect(codes(one('## [] 空のID\n問題\n### 答え\nx\n'))).toEqual(['missing_id'])
  })

  it('ID に使えない文字', () => {
    expect(codes(one('## [net 001] 空白入り\n問題\n### 答え\nx\n'))).toEqual(['invalid_id'])
    expect(codes(one('## [-x] 記号始まり\n問題\n### 答え\nx\n'))).toEqual(['invalid_id'])
  })

  it('タイトルがない', () => {
    expect(codes(one('## [t-1]\n問題\n### 答え\nx\n'))).toEqual(['missing_title'])
  })

  it('問題文がない', () => {
    const q = one('## [p-1] 問題文なし\n- [x] A\n- [ ] B\n')
    expect(codes(q)).toEqual(['missing_prompt'])
    expect(q.issues[0]?.line).toBe(1)
  })

  it('正解がない', () => {
    const q = one('## [c-1] 正解なし\n問題\n- [ ] A\n- [ ] B\n')
    expect(codes(q)).toEqual(['no_correct_choice'])
    expect(q.issues[0]?.line).toBe(3)
  })

  it('選択肢も答えもない、答えが空', () => {
    expect(codes(one('## [a-1] 答えなし\n問題\n'))).toEqual(['missing_answer'])
    const q = one('## [a-2] 空の答え\n問題\n\n### 答え\n\n### 解説\n解説\n')
    expect(codes(q)).toEqual(['empty_answer'])
    expect(q.issues[0]?.line).toBe(4)
  })

  it('選択肢が1つ、空の選択肢、チェックボックスのない項目', () => {
    expect(codes(one('## [s-1] 1つ\n問題\n- [x] A\n'))).toEqual(['too_few_choices'])
    expect(codes(one('## [s-2] 空\n問題\n- [x] A\n- [ ]\n- [ ] C\n'))).toEqual(['empty_choice'])
    const mixed = one('## [s-3] 混在\n問題\n- [x] A\n- B\n- [ ] C\n')
    expect(codes(mixed)).toEqual(['mixed_choice_list'])
    expect(mixed.issues[0]?.line).toBe(4)
  })

  it('選択肢のリストが2つ', () => {
    expect(codes(one('## [m-1] 2つ\n問題\n- [x] A\n- [ ] B\n\n文\n\n- [ ] C\n- [x] D\n'))).toEqual([
      'multiple_choice_lists',
    ])
  })

  it('選択問題に ### 答え がある', () => {
    expect(codes(one('## [w-1] 混在\n問題\n- [x] A\n- [ ] B\n### 答え\nA\n'))).toEqual([
      'answer_with_choices',
    ])
  })

  it('### 答え が2つ', () => {
    expect(codes(one('## [d-1] 重複\n問題\n### 答え\nx\n### 答え\ny\n'))).toEqual([
      'duplicate_section',
    ])
  })

  it('type コメントの不備', () => {
    expect(codes(one('## [y-1] 不明\n<!-- type: radio -->\n問題\n- [x] A\n- [ ] B\n'))).toEqual([
      'unknown_type',
    ])
    expect(
      codes(one('## [y-2] 位置違い\n問題\n<!-- type: checkbox -->\n- [x] A\n- [ ] B\n')),
    ).toEqual(['misplaced_type_comment'])
    expect(codes(one('## [y-3] 選択肢なし\n<!-- type: checkbox -->\n問題\n### 答え\nx\n'))).toEqual(
      ['checkbox_without_choices'],
    )
  })

  it('参照形式の画像', () => {
    const q = one('## [r-1] 参照\n問題 ![図][fig]\n\n[fig]: a.png\n\n### 答え\nx\n')
    expect(codes(q)).toEqual(['image_reference_unsupported'])
    expect(q.issues[0]?.line).toBe(2)
  })

  it('1つの問題に複数の不備があればすべて報告する', () => {
    expect(codes(one('## [bad id]\n- [ ] A\n'))).toEqual([
      'invalid_id',
      'missing_title',
      'too_few_choices',
      'no_correct_choice',
      'missing_prompt',
    ])
  })
})

describe('buildWorkspace', () => {
  const scan = (files: Record<string, string>, images: string[] = []) => ({
    root: '/ws',
    markdownFiles: Object.entries(files).map(([path, content]) => ({ path, content })),
    imageFiles: images,
    skippedFiles: [],
  })

  it('不正な問題だけを除外し、他の問題は読み込む', () => {
    const ws = buildWorkspace(
      scan({
        'a.md': '## [ok-1] 正常\n問題\n### 答え\nx\n\n## [ng-1] 正解なし\n問題\n- [ ] A\n- [ ] B\n',
        'b.md': '## [ok-2] 正常2\n問題\n- [x] A\n- [ ] B\n',
      }),
    )
    expect(ws.questions.map((q) => q.id)).toEqual(['ok-1', 'ok-2'])
    expect(ws.excluded).toEqual([
      {
        file: 'a.md',
        line: 6,
        id: 'ng-1',
        title: '正解なし',
        issues: [{ code: 'no_correct_choice', line: 8, message: expect.any(String) }],
      },
    ])
  })

  it('ID が重複した問題はすべて除外し、相手の場所を示す', () => {
    const ws = buildWorkspace(
      scan({
        'a.md': '## [dup-1] 1つ目\n問題\n### 答え\nx\n',
        'sub/b.md': '\n\n## [dup-1] 2つ目\n問題\n### 答え\ny\n',
        'c.md': '## [uniq-1] 唯一\n問題\n### 答え\nz\n',
      }),
    )
    expect(ws.questions.map((q) => q.id)).toEqual(['uniq-1'])
    expect(ws.excluded.map((e) => [e.file, e.line, e.issues[0]?.code])).toEqual([
      ['a.md', 1, 'duplicate_id'],
      ['sub/b.md', 3, 'duplicate_id'],
    ])
    expect(ws.excluded[0]?.issues[0]?.message).toContain('sub/b.md:3')
  })

  it('画像は Markdown ファイルからの相対パスで探し、なければ除外する', () => {
    const md = (img: string) => `## [img-${img.length}] 画像\n問題\n![図](${img})\n### 答え\nx\n`
    const files = {
      'net/a.md': md('images/ok.png'),
      'net/b.md': md('../shared/ok%20space.png'),
      'net/c.md': md('images/missing.png'),
      'net/d.md': md('../../outside.png'),
      'net/e.md': md('https://example.com/x.png'),
      'net/f.md': md('images/doc.pdf'),
      'net/g.md': md('/abs/x.png'),
    }
    const ws = buildWorkspace(scan(files, ['net/images/ok.png', 'shared/ok space.png']))
    expect(ws.questions.map((q) => q.file)).toEqual(['net/a.md', 'net/b.md'])
    expect(ws.excluded.map((e) => [e.file, e.issues[0]?.code, e.issues[0]?.line])).toEqual([
      ['net/c.md', 'image_not_found', 3],
      ['net/d.md', 'image_outside_workspace', 3],
      ['net/e.md', 'image_not_relative', 3],
      ['net/f.md', 'image_unsupported_type', 3],
      ['net/g.md', 'image_not_relative', 3],
    ])
  })

  it('答えと解説と選択肢の中の画像も確認する', () => {
    const ws = buildWorkspace(
      scan(
        {
          'a.md':
            '## [i-1] 選択肢の画像\n問題\n- [x] ![A](a.png)\n- [ ] B\n### 解説\n![解説](missing.png)\n',
        },
        ['a.png'],
      ),
    )
    expect(ws.excluded[0]?.issues.map((i) => [i.code, i.line])).toEqual([['image_not_found', 6]])
  })

  it('読めなかったファイルを除外一覧に出す', () => {
    const ws = buildWorkspace({
      root: '/ws',
      markdownFiles: [],
      imageFiles: [],
      skippedFiles: [{ path: 'big.md', reason: 'ファイルが大きすぎます' }],
    })
    expect(ws.excluded[0]).toMatchObject({
      file: 'big.md',
      line: 1,
      issues: [{ code: 'file_unreadable' }],
    })
  })
})
