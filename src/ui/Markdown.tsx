/**
 * 問題の Markdown を表示する。
 * - HTML は描画しない（skipHtml。rehype-raw は使わない）
 * - 画像は Markdown ファイルからの相対パスを解決し、バックエンドの画像 URL に置き換える
 * - リンクはアプリの画面を移動させないよう、ただの文字として表示する
 * - `{本文|ふりがな}` はふりがなつき（`<ruby>`）で表示する
 */
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { resolveImagePath } from '../core/paths'
import { useBackend } from './context'
import { remarkRuby } from './ruby'

export function Markdown({
  source,
  file,
  inline = false,
}: {
  source: string
  file: string
  inline?: boolean
}) {
  const backend = useBackend()
  return (
    <div className={inline ? 'md md-inline' : 'md'}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkRuby]}
        skipHtml
        urlTransform={(url, key) => {
          if (key === 'src') {
            const r = resolveImagePath(file, url)
            return r.ok ? backend.imageUrl(r.path) : ''
          }
          return defaultUrlTransform(url)
        }}
        components={{
          a: ({ children, href }) => (
            <span className="md-link" title={href ?? undefined}>
              {children}
            </span>
          ),
          img: ({ src, alt }) =>
            src ? (
              <img src={String(src)} alt={alt ?? ''} loading="lazy" />
            ) : (
              <span className="md-missing">[画像: {alt}]</span>
            ),
          input: () => null,
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  )
}
