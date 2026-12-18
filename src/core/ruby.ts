/**
 * ふりがな（ルビ）の記法 `{本文|ふりがな}` を扱う。
 * 本文とふりがなには `{` `}` `|` と改行を含められない。空白だけの本文やふりがなは記法とみなさない。
 * Markdown の構文木では、コードとインラインコードの中は対象にしない。
 */
import type { Nodes, PhrasingContent, Root, Text } from 'mdast'

export type RubySegment =
  | { kind: 'text'; text: string; start: number }
  | { kind: 'ruby'; base: string; reading: string; start: number }

const RUBY = /\{([^{}|\n]+)\|([^{}|\n]+)\}/g

/** 文字列を、ふりがなのない部分とふりがなの部分に分ける。`start` は元の文字列での開始位置 */
export function splitRuby(text: string): RubySegment[] {
  const segments: RubySegment[] = []
  // cursor より前は分割済み。記法とみなさなかった `{...|...}` は、次の文字列の部分に含まれる
  let cursor = 0
  for (const m of text.matchAll(RUBY)) {
    const base = (m[1] ?? '').trim()
    const reading = (m[2] ?? '').trim()
    if (base === '' || reading === '') continue
    if (m.index > cursor) {
      segments.push({ kind: 'text', text: text.slice(cursor, m.index), start: cursor })
    }
    segments.push({ kind: 'ruby', base, reading, start: m.index })
    cursor = m.index + m[0].length
  }
  if (cursor < text.length) {
    segments.push({ kind: 'text', text: text.slice(cursor), start: cursor })
  }
  return segments
}

/** ふりがなを除き、本文だけの文字列にする（並べ替えなど、表示以外で使う） */
export function stripRuby(text: string): string {
  return splitRuby(text)
    .map((s) => (s.kind === 'text' ? s.text : s.base))
    .join('')
}

/**
 * 構文木の文字列の中のふりがなを、HTML の `<ruby>` 要素になる節に置き換える。
 * mdast にはルビの節の種類がないため、強調の節に `data.hName` と `data.hChildren` を付け、
 * HTML への変換で `<ruby>本文<rp>(</rp><rt>ふりがな</rt><rp>)</rp></ruby>` になるようにする。
 */
export function applyRuby(tree: Root): void {
  visit(tree)
}

function visit(node: Nodes): void {
  if (!('children' in node)) return
  const children: Nodes[] = []
  for (const child of node.children) {
    if (child.type === 'text') {
      children.push(...rubyNodes(child))
    } else {
      visit(child)
      children.push(child)
    }
  }
  const parent = node as { children: Nodes[] }
  parent.children = children
}

function rubyNodes(node: Text): PhrasingContent[] {
  const segments = splitRuby(node.value)
  if (!segments.some((s) => s.kind === 'ruby')) return [node]
  return segments.map(segmentNode)
}

function segmentNode(s: RubySegment): PhrasingContent {
  return s.kind === 'text' ? { type: 'text', value: s.text } : rubyNode(s.base, s.reading)
}

function rubyNode(base: string, reading: string): PhrasingContent {
  const text = (value: string) => ({ type: 'text', value })
  const element = (tagName: string, value: string) => ({
    type: 'element',
    tagName,
    properties: {},
    children: [text(value)],
  })
  const node = {
    type: 'emphasis',
    children: [],
    data: {
      hName: 'ruby',
      hProperties: {},
      hChildren: [text(base), element('rp', '('), element('rt', reading), element('rp', ')')],
    },
  }
  return node as unknown as PhrasingContent
}
