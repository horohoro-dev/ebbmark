/** ワークスペース内の相対パスの扱い。区切りは常に `/` とする */

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp'] as const

export type ResolveResult =
  | { ok: true; path: string }
  | { ok: false; reason: 'not_relative' | 'outside_workspace' | 'unsupported_type' }

/** Markdown ファイルのあるフォルダ（`a/b.md` なら `a`、直下なら空文字） */
export function dirnameOf(file: string): string {
  const i = file.lastIndexOf('/')
  return i < 0 ? '' : file.slice(0, i)
}

function decode(url: string): string {
  try {
    return decodeURIComponent(url)
  } catch {
    return url
  }
}

/**
 * Markdown に書かれた画像のパスを、ワークスペースからの相対パスに変換する。
 * パスは Markdown ファイルからの相対パスとして解釈する。
 */
export function resolveImagePath(markdownFile: string, url: string): ResolveResult {
  const raw = url.trim()
  // スキームつき（https: や file: など）、絶対パス、プロトコル相対は受け付けない
  if (
    raw === '' ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) ||
    raw.startsWith('/') ||
    raw.startsWith('\\')
  ) {
    return { ok: false, reason: 'not_relative' }
  }
  const withoutQuery = raw.split(/[?#]/)[0] ?? ''
  const decoded = decode(withoutQuery).replace(/\\/g, '/')
  const segments = dirnameOf(markdownFile)
    .split('/')
    .filter((s) => s !== '')
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (segments.length === 0) return { ok: false, reason: 'outside_workspace' }
      segments.pop()
      continue
    }
    segments.push(part)
  }
  const path = segments.join('/')
  const ext = path.includes('.') ? (path.split('.').pop() ?? '').toLowerCase() : ''
  if (!(IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
    return { ok: false, reason: 'unsupported_type' }
  }
  return { ok: true, path }
}
