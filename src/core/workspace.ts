/**
 * 走査結果（Markdown の本文と画像の一覧）から、出題できる問題と除外した問題を作る。
 * 1問の不備ではその1問だけを除外し、他の問題の読み込みは続ける。
 */
import { issue, type ParsedQuestion, parseMarkdownFile } from './parser'
import { resolveImagePath } from './paths'
import type { ExcludedQuestion, Issue, LoadedWorkspace, Question, ScanResult } from './types'

function checkImages(q: ParsedQuestion, imageFiles: Set<string>): Issue[] {
  const issues: Issue[] = []
  for (const img of q.images) {
    const r = resolveImagePath(q.file, img.url)
    if (!r.ok) {
      const code =
        r.reason === 'not_relative'
          ? 'image_not_relative'
          : r.reason === 'outside_workspace'
            ? 'image_outside_workspace'
            : 'image_unsupported_type'
      issues.push(issue(code, img.line, img.url))
    } else if (!imageFiles.has(r.path)) {
      issues.push(issue('image_not_found', img.line, img.url))
    }
  }
  return issues
}

function compareLocation(a: { file: string; line: number }, b: { file: string; line: number }) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1
  return a.line - b.line
}

export function buildWorkspace(scan: ScanResult): LoadedWorkspace {
  const parsed: ParsedQuestion[] = []
  const excluded: ExcludedQuestion[] = []

  for (const skipped of scan.skippedFiles) {
    excluded.push({
      file: skipped.path,
      line: 1,
      id: null,
      title: null,
      issues: [issue('file_unreadable', 1, skipped.reason)],
    })
  }

  for (const file of scan.markdownFiles) {
    try {
      parsed.push(...parseMarkdownFile(file.path, file.content))
    } catch (e) {
      // 想定外の例外でも、このファイルだけを除外して他のファイルは読み続ける
      excluded.push({
        file: file.path,
        line: 1,
        id: null,
        title: null,
        issues: [issue('file_unreadable', 1, e instanceof Error ? e.message : String(e))],
      })
    }
  }

  // ID の重複は、重複したすべての問題を除外する
  const byId = new Map<string, ParsedQuestion[]>()
  for (const q of parsed) {
    if (q.id === null) continue
    const list = byId.get(q.id) ?? []
    list.push(q)
    byId.set(q.id, list)
  }
  for (const list of byId.values()) {
    if (list.length < 2) continue
    for (const q of list) {
      const others = list
        .filter((o) => o !== q)
        .map((o) => `${o.file}:${o.line}`)
        .join(', ')
      q.issues.push(issue('duplicate_id', q.line, `ほかの場所: ${others}`))
    }
  }

  const imageFiles = new Set(scan.imageFiles)
  const questions: Question[] = []
  for (const q of parsed) {
    const issues = [...q.issues, ...checkImages(q, imageFiles)]
    if (issues.length > 0 || q.id === null || q.title === null) {
      excluded.push({
        file: q.file,
        line: q.line,
        id: q.id,
        title: q.title,
        issues: issues.sort((a, b) => a.line - b.line),
      })
      continue
    }
    questions.push({
      id: q.id,
      title: q.title,
      kind: q.kind,
      file: q.file,
      line: q.line,
      prompt: q.prompt,
      choices: q.choices,
      answer: q.answer,
      explanation: q.explanation,
    })
  }

  questions.sort(compareLocation)
  excluded.sort(compareLocation)
  return { root: scan.root, questions, excluded }
}
