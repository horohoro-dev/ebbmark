/** 除外した問題の一覧。ファイル名・行番号・理由を表示し、AI への修正指示用にコピーできる */
import { exclusionListLocator, exclusionLocator, locationLabel } from '../core/locate'
import type { ExcludedQuestion } from '../core/types'
import { CopyButton } from './CopyButton'
import { RubyText } from './ruby'

export function Excluded({ excluded }: { excluded: ExcludedQuestion[] }) {
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>除外した問題（{excluded.length} 件）</h2>
        {excluded.length > 0 && (
          <CopyButton text={exclusionListLocator(excluded)} label="すべてコピー" />
        )}
      </div>
      <p className="hint">
        不備のある問題は出題しません。ほかの問題はそのまま出題されます。学習履歴は残ります。
      </p>
      {excluded.length === 0 ? (
        <p>除外した問題はありません。</p>
      ) : (
        <ul className="excluded">
          {excluded.map((e) => (
            <li key={`${e.file}:${e.line}`} className="excluded-item">
              <div className="excluded-head">
                <span className="mono">{locationLabel(e.file, e.line)}</span>
                <span className="qid">{e.id ?? 'ID なし'}</span>
                <span>{e.title ? <RubyText text={e.title} /> : '（タイトルなし）'}</span>
                <CopyButton text={exclusionLocator(e)} label="コピー" />
              </div>
              <ul className="issues">
                {e.issues.map((i) => (
                  <li key={`${i.code}:${i.line}:${i.message}`}>
                    <span className="mono small">{i.line} 行目</span> {i.message}{' '}
                    <code className="small">{i.code}</code>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
