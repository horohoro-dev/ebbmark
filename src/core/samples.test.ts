/**
 * samples/ の問題集が仕様どおりに読めるかを確かめる。
 * 不正な問題には `<!-- 除外理由: コード -->` を書いておき、実際の除外理由と一致するかを見る。
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildWorkspace } from './workspace'

function scanSamples() {
  const root = path.resolve(__dirname, '../../samples')
  const markdownFiles: { path: string; content: string }[] = []
  const imageFiles: string[] = []
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(path.join(dir, e.name), r)
      else if (/\.(md|markdown)$/i.test(e.name))
        markdownFiles.push({ path: r, content: fs.readFileSync(path.join(dir, e.name), 'utf8') })
      else imageFiles.push(r)
    }
  }
  walk(root, '')
  return { root, markdownFiles, imageFiles, skippedFiles: [] }
}

describe('samples/', () => {
  const scan = scanSamples()
  const ws = buildWorkspace(scan)

  it('正常な問題をすべて読み込む', () => {
    expect(ws.questions.map((q) => q.id).sort()).toEqual(
      ['js-001', 'js-002', 'js-003', 'net-001', 'net-002', 'net-003', 'net-004', 'safe-001'].sort(),
    )
  })

  it('正常な問題のフォルダには除外がない', () => {
    expect(ws.excluded.filter((e) => !e.file.startsWith('invalid/'))).toEqual([])
  })

  it('不正な問題は、コメントに書いた理由で除外される', () => {
    for (const file of scan.markdownFiles.filter((f) => f.path.startsWith('invalid/'))) {
      const lines = file.content.split('\n')
      const expected: [number, string][] = []
      lines.forEach((l, i) => {
        if (!l.startsWith('## ')) return
        // 見出しから次の見出しまでにある「除外理由: コード」を集める
        const rest = lines.slice(i + 1)
        const end = rest.findIndex((x) => x.startsWith('## '))
        const block = (end < 0 ? rest : rest.slice(0, end)).join('\n')
        const m = /除外理由: ([a-z_]+)/.exec(block)
        if (m?.[1]) expected.push([i + 1, m[1]])
      })
      const actual = ws.excluded
        .filter((e) => e.file === file.path)
        .map((e) => [e.line, e.issues.map((x) => x.code).join(',')] as [number, string])
      expect(actual, file.path).toEqual(expected)
    }
  })
})
