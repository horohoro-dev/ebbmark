import { locationLabel, questionLocator } from '../core/locate'
import { CopyButton } from './CopyButton'
import { RubyText } from './ruby'

/** 出題画面・回答画面・サマリーで、問題を特定するための ID・タイトル・場所を表示する */
export function QuestionHeader({
  id,
  title,
  file,
  line,
  badge,
}: {
  id: string
  title: string | null
  file: string | null
  line: number | null
  badge?: string
}) {
  return (
    <header className="qheader">
      <div className="qheader-main">
        <span className="qid">{id}</span>
        <h2 className="qtitle">{title ? <RubyText text={title} /> : '（タイトル不明）'}</h2>
        {badge && <span className="badge">{badge}</span>}
      </div>
      <div className="qheader-sub">
        <span className="qloc">
          {file && line ? locationLabel(file, line) : 'ワークスペースに見つかりません'}
        </span>
        <CopyButton text={questionLocator({ id, title, file, line })} />
      </div>
    </header>
  )
}
