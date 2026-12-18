/**
 * Markdown ファイルを問題に分割し、1問ずつ検証する。
 *
 * 見出しや選択肢の判定には構文木（mdast）を使う。行単位の正規表現は使わない。
 * コードブロック内の `## [ID]` や `- [ ]` を、問題の区切りや選択肢と誤認しないためである。
 */
import type { Heading, Html, List, ListItem, Nodes, Root, RootContent } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import type { Choice, ExclusionCode, Issue, QuestionKind } from './types'

/** ID に使える文字。英数字で始まり、英数字・`-`・`_`・`.` が続く。64 文字まで */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

const ANSWER_HEADING = '答え'
const EXPLANATION_HEADING = '解説'
const TYPE_COMMENT = /^<!--\s*type\s*:\s*([^\s>]*)\s*-->$/i

/** 1問分の解析結果。検証で見つかった不備は issues に入る */
export interface ParsedQuestion {
  file: string
  line: number
  id: string | null
  title: string | null
  kind: QuestionKind
  prompt: string
  choices: Choice[]
  answer: string | null
  explanation: string | null
  /** 問題内の画像（Markdown に書かれたままの URL と行番号） */
  images: { url: string; line: number }[]
  issues: Issue[]
}

export const ISSUE_MESSAGES: Record<ExclusionCode, string> = {
  file_unreadable: 'ファイルを読み込めません',
  missing_id: '見出しに [ID] がありません',
  invalid_id:
    'ID の形式が不正です。英数字で始め、英数字と「-」「_」「.」だけを使い、64 文字以内にしてください',
  duplicate_id: '同じ ID の問題が複数あります',
  missing_title: '見出しにタイトルがありません',
  missing_prompt: '問題文がありません',
  missing_answer: '選択肢も「### 答え」もありません',
  empty_answer: '「### 答え」の本文が空です',
  answer_with_choices: '選択問題に「### 答え」があります。選択問題では「### 解説」を使ってください',
  duplicate_section: '同じ見出し（### 答え / ### 解説）が複数あります',
  too_few_choices: '選択肢が 2 つ未満です',
  empty_choice: '本文が空の選択肢があります',
  no_correct_choice: '正解の選択肢（- [x]）がありません',
  mixed_choice_list: '選択肢のリストに、チェックボックスのない項目が混ざっています',
  multiple_choice_lists: '選択肢のリストが複数あります',
  unknown_type: '<!-- type: ... --> の値が不明です（使えるのは checkbox のみ）',
  misplaced_type_comment: '<!-- type: ... --> は見出しの直後に書いてください',
  checkbox_without_choices: '<!-- type: checkbox --> がありますが選択肢がありません',
  image_not_found: '画像が見つかりません',
  image_outside_workspace: '画像のパスがワークスペースの外を指しています',
  image_not_relative:
    '画像のパスは Markdown ファイルからの相対パスで書いてください（URL や絶対パスは使えません）',
  image_unsupported_type: '画像として扱えない拡張子です',
  image_reference_unsupported:
    '参照形式の画像（![説明][参照名]）は使えません。![説明](パス) と書いてください',
}

export function issue(code: ExclusionCode, line: number, detail?: string): Issue {
  const base = ISSUE_MESSAGES[code]
  return { code, line, message: detail ? `${base}: ${detail}` : base }
}

function parseTree(content: string): Root {
  return fromMarkdown(content, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })
}

function startOffset(node: Nodes): number {
  return node.position?.start.offset ?? 0
}
function endOffset(node: Nodes): number {
  return node.position?.end.offset ?? 0
}
function startLine(node: Nodes): number {
  return node.position?.start.line ?? 1
}

/** 見出しの本文（`## ` と末尾の `#` を除いた生の文字列） */
function headingSource(content: string, heading: Heading): string {
  const raw = content.slice(startOffset(heading), endOffset(heading))
  return raw
    .replace(/^#{1,6}[ \t]*/, '')
    .replace(/[ \t]+#+[ \t]*$/, '')
    .trim()
}

function plainText(node: Nodes): string {
  if ('value' in node && typeof node.value === 'string') return node.value
  if ('children' in node) return (node.children as Nodes[]).map(plainText).join('')
  return ''
}

function isSectionHeading(node: RootContent): node is Heading {
  if (node.type !== 'heading' || node.depth !== 3) return false
  const text = plainText(node).trim()
  return text === ANSWER_HEADING || text === EXPLANATION_HEADING
}

function isTaskItem(item: ListItem): boolean {
  return typeof item.checked === 'boolean'
}

/** `- [ ]` だけの項目は GFM ではタスクにならず、本文が "[ ]" の通常項目になる */
function isEmptyTaskLike(content: string, item: ListItem): boolean {
  const text = content.slice(startOffset(item), endOffset(item))
  return /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s*$/.test(text)
}

function isChoiceList(content: string, node: RootContent): node is List {
  if (node.type !== 'list') return false
  return node.children.some((item) => isTaskItem(item) || isEmptyTaskLike(content, item))
}

function sliceTrim(content: string, from: number, to: number): string {
  return from < to ? content.slice(from, to).trim() : ''
}

function collectImages(nodes: Nodes[], images: ParsedQuestion['images'], issues: Issue[]): void {
  for (const node of nodes) {
    if (node.type === 'image') {
      images.push({ url: node.url, line: startLine(node) })
    } else if (node.type === 'imageReference') {
      issues.push(issue('image_reference_unsupported', startLine(node)))
    }
    if ('children' in node) collectImages(node.children as Nodes[], images, issues)
  }
}

function collectTypeComments(nodes: Nodes[], found: Html[]): void {
  for (const node of nodes) {
    if (node.type === 'html' && TYPE_COMMENT.test(node.value.trim())) found.push(node)
    if ('children' in node) collectTypeComments(node.children as Nodes[], found)
  }
}

/**
 * 1問分のノード列（見出しを除く）を解析する。
 * blockEnd はこの問題の範囲の終わり（次の区切り見出しの先頭、またはファイル末尾）のオフセット。
 */
function parseBlock(
  file: string,
  content: string,
  heading: Heading,
  nodes: RootContent[],
  blockEnd: number,
): ParsedQuestion {
  const issues: Issue[] = []
  const line = startLine(heading)

  // 見出し: `[ID] タイトル`
  const headingText = headingSource(content, heading)
  let id: string | null = null
  let title: string | null = null
  const m = /^\[([^\]]*)\]\s*(.*)$/.exec(headingText)
  if (!m) {
    title = headingText || null
    issues.push(issue('missing_id', line))
  } else {
    const rawId = (m[1] ?? '').trim()
    title = (m[2] ?? '').trim() || null
    if (rawId === '') {
      issues.push(issue('missing_id', line))
    } else {
      id = rawId
      if (!ID_PATTERN.test(rawId)) issues.push(issue('invalid_id', line, rawId))
    }
  }
  if (!title) issues.push(issue('missing_title', line))

  // 見出し直後の `<!-- type: checkbox -->`
  let explicitType: string | null = null
  let index = 0
  const first = nodes[0]
  if (first && first.type === 'html') {
    const tm = TYPE_COMMENT.exec(first.value.trim())
    if (tm) {
      explicitType = (tm[1] ?? '').toLowerCase()
      index = 1
      if (explicitType !== 'checkbox') issues.push(issue('unknown_type', startLine(first), tm[1]))
    }
  }
  const strayTypeComments: Html[] = []
  collectTypeComments(nodes.slice(index) as Nodes[], strayTypeComments)
  for (const c of strayTypeComments) issues.push(issue('misplaced_type_comment', startLine(c)))

  // 本文と ### 答え / ### 解説 に分ける
  const bodyStart = index < nodes.length ? startOffset(nodes[index] as Nodes) : endOffset(heading)
  const sectionIndex = nodes.findIndex((n, i) => i >= index && isSectionHeading(n))
  const bodyNodes = nodes.slice(index, sectionIndex < 0 ? nodes.length : sectionIndex)
  const firstSection = sectionIndex < 0 ? undefined : nodes[sectionIndex]
  const bodyEnd = firstSection ? startOffset(firstSection) : blockEnd

  let answer: string | null = null
  let explanation: string | null = null
  let answerLine = 0
  if (sectionIndex >= 0) {
    const sectionHeadings = nodes
      .map((n, i) => ({ n, i }))
      .filter(({ n, i }) => i >= sectionIndex && isSectionHeading(n))
    sectionHeadings.forEach(({ n }, k) => {
      const h = n as Heading
      const name = plainText(h).trim()
      const next = sectionHeadings[k + 1]
      const text = sliceTrim(content, endOffset(h), next ? startOffset(next.n) : blockEnd)
      if (name === ANSWER_HEADING) {
        if (answer !== null) issues.push(issue('duplicate_section', startLine(h), '### 答え'))
        else {
          answer = text
          answerLine = startLine(h)
        }
      } else {
        if (explanation !== null) issues.push(issue('duplicate_section', startLine(h), '### 解説'))
        else explanation = text
      }
    })
  }

  // 選択肢
  const choiceLists = bodyNodes.filter((n) => isChoiceList(content, n))
  let choices: Choice[] = []
  let promptParts: string[]
  if (choiceLists.length > 1) {
    issues.push(issue('multiple_choice_lists', startLine(choiceLists[1] as List)))
  }
  const choiceList = choiceLists[0]
  if (choiceList) {
    let emptyReported = false
    choices = choiceList.children.map((item, i) => {
      if (!isTaskItem(item)) {
        if (isEmptyTaskLike(content, item)) {
          if (!emptyReported) issues.push(issue('empty_choice', startLine(item)))
          emptyReported = true
        } else {
          issues.push(issue('mixed_choice_list', startLine(item)))
        }
        return { index: i, markdown: '', correct: false }
      }
      const firstChild = item.children[0]
      // 本文が書式で始まると、段落の位置がチェックボックスの印 `[x]` の前を指すことがある
      const markdown = firstChild
        ? sliceTrim(content, startOffset(firstChild), endOffset(item)).replace(
            /^\[[ xX]\][ \t]*/,
            '',
          )
        : ''
      if (markdown === '' && !emptyReported) {
        issues.push(issue('empty_choice', startLine(item)))
        emptyReported = true
      }
      return { index: i, markdown, correct: item.checked === true }
    })
    promptParts = [
      sliceTrim(content, bodyStart, startOffset(choiceList)),
      sliceTrim(content, endOffset(choiceList), bodyEnd),
    ]
    if (choices.length < 2) issues.push(issue('too_few_choices', startLine(choiceList)))
    if (!choices.some((c) => c.correct))
      issues.push(issue('no_correct_choice', startLine(choiceList)))
    if (answer !== null) issues.push(issue('answer_with_choices', answerLine))
  } else {
    promptParts = [sliceTrim(content, bodyStart, bodyEnd)]
    if (explicitType === 'checkbox') issues.push(issue('checkbox_without_choices', line))
    if (answer === null) issues.push(issue('missing_answer', line))
    else if (answer === '') issues.push(issue('empty_answer', answerLine))
  }
  const prompt = promptParts.filter((p) => p !== '').join('\n\n')
  // HTML コメントは表示されないので、コメントだけの問題文は問題文なしとみなす
  if (prompt.replace(/<!--[\s\S]*?-->/g, '').trim() === '')
    issues.push(issue('missing_prompt', line))

  let kind: QuestionKind = 'self'
  if (choiceList) {
    const correctCount = choices.filter((c) => c.correct).length
    kind = explicitType === 'checkbox' || correctCount >= 2 ? 'checkbox' : 'radio'
  }

  const images: ParsedQuestion['images'] = []
  collectImages(nodes as Nodes[], images, issues)

  return {
    file,
    line,
    id,
    title,
    kind,
    prompt,
    choices,
    answer: choiceList ? null : answer,
    explanation: explanation === '' ? null : explanation,
    images,
    issues,
  }
}

/**
 * 1つの Markdown ファイルを問題に分割する。
 *
 * 見出しレベル 2（`##`）が問題の始まりで、次のレベル 1 か 2 の見出しまでが1問になる。
 * 最初のレベル 2 見出しより前の内容と、レベル 1 見出しから次のレベル 2 見出しまでの内容は無視する。
 */
export function parseMarkdownFile(file: string, content: string): ParsedQuestion[] {
  const tree = parseTree(content)
  const result: ParsedQuestion[] = []
  const children = tree.children
  let current: { heading: Heading; nodes: RootContent[] } | null = null

  const flush = (end: number) => {
    if (current) result.push(parseBlock(file, content, current.heading, current.nodes, end))
    current = null
  }

  for (const node of children) {
    if (node.type === 'heading' && node.depth <= 2) {
      flush(startOffset(node))
      if (node.depth === 2) current = { heading: node, nodes: [] }
      continue
    }
    if (current) (current as { nodes: RootContent[] }).nodes.push(node)
  }
  flush(content.length)
  return result
}
