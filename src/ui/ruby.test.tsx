import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { describe, expect, it } from 'vitest'
import { RubyText, remarkRuby } from './ruby'

const render = (md: string) =>
  renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkRuby]} skipHtml>
      {md}
    </ReactMarkdown>,
  )

describe('remarkRuby', () => {
  it('Markdown の本文のふりがなを ruby 要素にする', () => {
    expect(render('{TCP|ティーシーピー}の特徴')).toBe(
      '<p><ruby>TCP<rp>(</rp><rt>ティーシーピー</rt><rp>)</rp></ruby>の特徴</p>',
    )
  })

  it('インラインコードの中はそのまま表示する', () => {
    expect(render('`{a|b}`')).toBe('<p><code>{a|b}</code></p>')
  })

  it('HTML の ruby タグは描画しない', () => {
    expect(render('<ruby>A<rt>エー</rt></ruby>')).not.toContain('<ruby>')
  })
})

describe('RubyText', () => {
  it('タイトルの文字列をふりがなつきで表示する', () => {
    expect(renderToStaticMarkup(<RubyText text="{DNS|ディーエヌエス}の役割" />)).toBe(
      '<ruby>DNS<rp>(</rp><rt>ディーエヌエス</rt><rp>)</rp></ruby><span>の役割</span>',
    )
  })
})
