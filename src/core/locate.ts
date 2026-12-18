/**
 * 問題を特定するためのコピー用の文字列。AI への修正指示に貼り付けて使う。
 * ファイルの場所はワークスペースからの相対パスと行番号で書く。
 */
import type { ExcludedQuestion } from './types'

export function locationLabel(file: string, line: number): string {
  return `${file}:${line}`
}

export function questionLocator(q: {
  id: string
  title: string | null
  file: string | null
  line: number | null
}): string {
  const lines = [`問題 [${q.id}] ${q.title ?? '（タイトル不明）'}`]
  lines.push(
    q.file && q.line
      ? `場所: ${locationLabel(q.file, q.line)}`
      : '場所: ワークスペースに見つかりません',
  )
  return lines.join('\n')
}

export function exclusionLocator(e: ExcludedQuestion): string {
  const head = e.id
    ? `問題 [${e.id}] ${e.title ?? '（タイトルなし）'}`
    : `問題（ID なし）${e.title ?? ''}`.trimEnd()
  const lines = [head, `場所: ${locationLabel(e.file, e.line)}`, '除外の理由:']
  for (const i of e.issues)
    lines.push(`- ${i.code}（${locationLabel(e.file, i.line)}）: ${i.message}`)
  return lines.join('\n')
}

export function exclusionListLocator(list: readonly ExcludedQuestion[]): string {
  return list.map(exclusionLocator).join('\n\n')
}
