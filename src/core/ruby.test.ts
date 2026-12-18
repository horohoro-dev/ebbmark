import type { Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import { describe, expect, it } from 'vitest'
import { applyRuby, splitRuby, stripRuby } from './ruby'

const parse = (md: string): Root =>
  fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })

type RubyLike = {
  data?: { hName?: string; hChildren?: { value?: string; children?: { value: string }[] }[] }
  children?: unknown[]
}

/** 構文木から、ふりがなに置き換えた節の本文とふりがなを順に集める */
function rubies(tree: Root): [string, string][] {
  const found: [string, string][] = []
  const walk = (node: unknown) => {
    const n = node as RubyLike
    if (n.data?.hName === 'ruby') {
      const [base, , rt] = n.data.hChildren ?? []
      found.push([base?.value ?? '', rt?.children?.[0]?.value ?? ''])
    }
    for (const c of n.children ?? []) walk(c)
  }
  walk(tree)
  return found
}

describe('splitRuby', () => {
  it('ふりがなの記法と、その前後の文字列に分ける', () => {
    const text = '通信は{TCP|ティーシーピー}で行う'
    expect(splitRuby(text)).toEqual([
      { kind: 'text', text: '通信は', start: 0 },
      { kind: 'ruby', base: 'TCP', reading: 'ティーシーピー', start: 3 },
      { kind: 'text', text: 'で行う', start: 16 },
    ])
  })

  it('1行に複数のふりがなを書ける。本文に空白を含めてよい', () => {
    const text = '{Route 53|ルートフィフティースリー}と{ALB|エーエルビー}'
    expect(splitRuby(text)).toEqual([
      { kind: 'ruby', base: 'Route 53', reading: 'ルートフィフティースリー', start: 0 },
      { kind: 'text', text: 'と', start: 23 },
      { kind: 'ruby', base: 'ALB', reading: 'エーエルビー', start: 24 },
    ])
  })

  it('記法がなければ、文字列をそのまま1つの部分として返す', () => {
    const text = 'ふりがなはない'
    expect(splitRuby(text)).toEqual([{ kind: 'text', text, start: 0 }])
    expect(splitRuby('')).toEqual([])
  })

  it('本文かふりがなが空白だけのものと、区切りが1つでないものは記法とみなさない', () => {
    const text = '{ |よみ}と{本文| }と{a}と{a|b|c}'
    expect(stripRuby(text)).toBe(text)
  })

  it('本文とふりがなの前後の空白を除く', () => {
    const text = '{ TCP | ティーシーピー }'
    expect(splitRuby(text)).toEqual([
      { kind: 'ruby', base: 'TCP', reading: 'ティーシーピー', start: 0 },
    ])
  })
})

describe('stripRuby', () => {
  it('ふりがなを除いて本文だけにする', () => {
    const text = '{TCP|ティーシーピー}の{3ウェイ|スリーウェイ}ハンドシェイク'
    expect(stripRuby(text)).toBe('TCPの3ウェイハンドシェイク')
  })
})

describe('applyRuby', () => {
  it('段落、箇条書き、強調、見出しの中のふりがなを置き換える', () => {
    const md = [
      '### {DNS|ディーエヌエス}',
      '',
      '{TCP|ティーシーピー}と**{UDP|ユーディーピー}**',
      '',
      '- {IP|アイピー}アドレス',
    ].join('\n')
    const tree = parse(md)
    applyRuby(tree)
    expect(rubies(tree)).toEqual([
      ['DNS', 'ディーエヌエス'],
      ['TCP', 'ティーシーピー'],
      ['UDP', 'ユーディーピー'],
      ['IP', 'アイピー'],
    ])
  })

  it('コードブロックとインラインコードの中は置き換えない', () => {
    const md = ['`{a|b}`', '', '```', '{TCP|ティーシーピー}', '```'].join('\n')
    const tree = parse(md)
    applyRuby(tree)
    expect(rubies(tree)).toEqual([])
  })

  it('表のセルでは、区切りの縦棒を `\\|` と書けばふりがなになる', () => {
    const md = ['| 語 | 意味 |', '| --- | --- |', '| {SYN\\|シン} | 同期 |'].join('\n')
    const tree = parse(md)
    applyRuby(tree)
    expect(rubies(tree)).toEqual([['SYN', 'シン']])
  })

  it('ふりがなのない文字列の節はそのまま残す', () => {
    const tree = parse('ふりがなはない')
    const before = JSON.stringify(tree)
    applyRuby(tree)
    expect(JSON.stringify(tree)).toBe(before)
  })
})
