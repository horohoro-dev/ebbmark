import { useState } from 'react'
import { useBackend } from './context'

/** ID とファイルの場所などをクリップボードにコピーするボタン */
export function CopyButton({
  text,
  label = 'ID と場所をコピー',
}: {
  text: string
  label?: string
}) {
  const backend = useBackend()
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  return (
    <button
      type="button"
      className="btn btn-small"
      title={text}
      onClick={async (e) => {
        e.stopPropagation()
        try {
          await backend.copyText(text)
          setState('done')
        } catch {
          setState('error')
        }
        setTimeout(() => setState('idle'), 1500)
      }}
    >
      {state === 'done' ? 'コピーしました' : state === 'error' ? 'コピーできません' : label}
    </button>
  )
}
