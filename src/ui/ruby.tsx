/** ふりがな（`{本文|ふりがな}`）を `<ruby>` で表示する */
import type { Root } from 'mdast'
import { applyRuby, splitRuby } from '../core/ruby'

/** react-markdown の remarkPlugins に渡す。Markdown の本文のふりがなを `<ruby>` にする */
export function remarkRuby() {
  return (tree: Root) => applyRuby(tree)
}

/** Markdown として描画しない文字列（問題のタイトルなど）を、ふりがなつきで表示する */
export function RubyText({ text }: { text: string }) {
  return (
    <>
      {splitRuby(text).map((s) =>
        s.kind === 'text' ? (
          <span key={s.start}>{s.text}</span>
        ) : (
          <ruby key={s.start}>
            {s.base}
            <rp>(</rp>
            <rt>{s.reading}</rt>
            <rp>)</rp>
          </ruby>
        ),
      )}
    </>
  )
}
