/** 問題の種類。radio と checkbox は選択問題、self は答えを見て自己採点する1問1答 */
export type QuestionKind = 'radio' | 'checkbox' | 'self'

export interface Choice {
  /** Markdown に書かれた順の番号（0 始まり）。採点はこの番号で行う */
  index: number
  /** 選択肢の本文（Markdown） */
  markdown: string
  correct: boolean
}

export interface Question {
  id: string
  title: string
  kind: QuestionKind
  /** ワークスペースからの相対パス。区切りは `/` */
  file: string
  /** 見出しの行番号（1 始まり） */
  line: number
  /** 問題文（Markdown）。選択肢のリストは含まない */
  prompt: string
  /** 選択肢。1問1答では空 */
  choices: Choice[]
  /** `### 答え` の本文。選択問題では null */
  answer: string | null
  /** `### 解説` の本文。ない場合は null */
  explanation: string | null
}

/** 除外の理由コード。docs/question-format.md の一覧と一致させる */
export type ExclusionCode =
  | 'file_unreadable'
  | 'missing_id'
  | 'invalid_id'
  | 'duplicate_id'
  | 'missing_title'
  | 'missing_prompt'
  | 'missing_answer'
  | 'empty_answer'
  | 'answer_with_choices'
  | 'duplicate_section'
  | 'too_few_choices'
  | 'empty_choice'
  | 'no_correct_choice'
  | 'mixed_choice_list'
  | 'multiple_choice_lists'
  | 'unknown_type'
  | 'misplaced_type_comment'
  | 'checkbox_without_choices'
  | 'image_not_found'
  | 'image_outside_workspace'
  | 'image_not_relative'
  | 'image_unsupported_type'
  | 'image_reference_unsupported'

export interface Issue {
  code: ExclusionCode
  /** 問題のある箇所の行番号（1 始まり） */
  line: number
  message: string
}

/** 除外した問題。1問に複数の理由があればすべて issues に入れる */
export interface ExcludedQuestion {
  file: string
  /** 見出しの行番号。ファイル単位の問題では 1 */
  line: number
  /** 読み取れた ID。ID がない場合は null */
  id: string | null
  title: string | null
  issues: Issue[]
}

/** バックエンドが返すワークスペースの走査結果 */
export interface ScanResult {
  root: string
  markdownFiles: { path: string; content: string }[]
  imageFiles: string[]
  skippedFiles: { path: string; reason: string }[]
}

export interface LoadedWorkspace {
  root: string
  questions: Question[]
  excluded: ExcludedQuestion[]
}
