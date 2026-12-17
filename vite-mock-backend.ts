/**
 * dev:web（`vite --mode web`）専用の模擬バックエンド。
 *
 * Tauri を使わずにブラウザで画面を確かめるため、Rust 側の走査と画像配信を Vite の開発サーバーで真似る。
 * 読むのは `samples/`（環境変数 EBBMARK_WEB_WORKSPACE で変更可）だけで、配布物には含まれない。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp'])
const MD_EXT = new Set(['md', 'markdown'])
const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
}

const extOf = (p: string) => path.extname(p).slice(1).toLowerCase()

function insideRoot(root: string, rel: string): string | null {
  if (rel === '' || rel.includes('\0') || path.isAbsolute(rel)) return null
  const full = path.resolve(root, rel)
  let real: string
  try {
    real = fs.realpathSync(full)
  } catch {
    return null
  }
  if (real !== root && !real.startsWith(root + path.sep)) return null
  return fs.statSync(real).isFile() ? real : null
}

function scan(root: string) {
  const markdownFiles: { path: string; content: string }[] = []
  const imageFiles: string[] = []
  const skippedFiles: { path: string; reason: string }[] = []
  const walk = (dir: string, rel: string) => {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const relPath = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) {
        walk(path.join(dir, e.name), relPath)
        continue
      }
      const ext = extOf(e.name)
      if (!MD_EXT.has(ext) && !IMAGE_EXT.has(ext)) continue
      const real = insideRoot(root, relPath)
      if (!real) {
        if (MD_EXT.has(ext))
          skippedFiles.push({ path: relPath, reason: 'ワークスペースの外のファイルは読めません' })
        continue
      }
      if (IMAGE_EXT.has(ext)) imageFiles.push(relPath)
      else
        markdownFiles.push({
          path: relPath,
          content: fs.readFileSync(real, 'utf8').replace(/^\uFEFF/, ''),
        })
    }
  }
  walk(root, '')
  return { root, markdownFiles, imageFiles, skippedFiles }
}

export function mockBackendPlugin(): Plugin {
  const root = fs.realpathSync(path.resolve(process.env.EBBMARK_WEB_WORKSPACE ?? 'samples'))
  return {
    name: 'ebbmark-mock-backend',
    configureServer(server) {
      server.watcher.add(root)
      const notify = (file: string) => {
        if (file.startsWith(root))
          server.ws.send({ type: 'custom', event: 'ebbmark:workspace-changed' })
      }
      server.watcher.on('add', notify)
      server.watcher.on('change', notify)
      server.watcher.on('unlink', notify)

      server.middlewares.use('/__mock/scan', (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(scan(root)))
      })
      server.middlewares.use('/__mock/img/', (req, res) => {
        const rel = decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0] ?? '')
        const real = insideRoot(root, rel)
        if (!real || !IMAGE_EXT.has(extOf(real))) {
          res.statusCode = 404
          res.end()
          return
        }
        res.setHeader('Content-Type', MIME[extOf(real)] ?? 'application/octet-stream')
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
        res.end(fs.readFileSync(real))
      })
    },
  }
}
