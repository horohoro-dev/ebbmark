import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Backend } from '../backend'
import {
  amendLastReview,
  emptyHistory,
  type HistoryData,
  parseHistory,
  recordReview,
  serializeHistory,
} from '../core/history'
import { queueStatus } from '../core/queue'
import { clampNewPerDay, DEFAULT_SETTINGS, parseSettings, type Settings } from '../core/settings'
import { activeSnoozed, snooze, unsnooze } from '../core/snooze'
import { createSrs, type Grade, type Srs } from '../core/srs'
import { buildRows, type RowFilter } from '../core/stats'
import type { LoadedWorkspace } from '../core/types'
import { buildWorkspace } from '../core/workspace'
import { BackendContext } from './context'
import { Detail } from './Detail'
import { Excluded } from './Excluded'
import { formatDateTime } from './format'
import { type RecordInput, Study } from './Study'
import { Summary } from './Summary'

type View =
  | { name: 'home' }
  | { name: 'study'; session: number }
  | { name: 'summary'; status?: RowFilter['status'] }
  | { name: 'detail'; id: string }
  | { name: 'excluded' }
  | { name: 'settings' }

export function App({ backend }: { backend: Backend }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS)
  const [history, setHistory] = useState<HistoryData>(emptyHistory())
  const historyRef = useRef<HistoryData>(emptyHistory())
  /** 履歴を読めなかったときの理由。この間は回答を記録せず、既存のファイルを上書きしない */
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [srs, setSrs] = useState<Srs | null>(null)
  const [workspace, setWorkspace] = useState<LoadedWorkspace | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<View>({ name: 'home' })
  const [dataLocation, setDataLocation] = useState('')
  const saveChain = useRef<Promise<void>>(Promise.resolve())

  const loadScan = useCallback(
    async (open: () => Promise<Parameters<typeof buildWorkspace>[0]>) => {
      try {
        const scan = await open()
        setWorkspace(buildWorkspace(scan))
        setWorkspaceError(null)
      } catch (e) {
        setWorkspaceError(String(e))
      }
    },
    [],
  )

  // 起動時: 設定と履歴を読み、前回のワークスペースを開く
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [s, srsInstance, location] = await Promise.all([
        backend.loadAppData('settings').then(parseSettings),
        createSrs(),
        backend.appDataLocation().catch(() => ''),
      ])
      if (cancelled) return
      settingsRef.current = s
      setSettings(s)
      setSrs(srsInstance)
      setDataLocation(location)
      try {
        const h = parseHistory(await backend.loadAppData('history'))
        historyRef.current = h
        setHistory(h)
      } catch (e) {
        setHistoryError(String(e instanceof Error ? e.message : e))
      }
      if (s.workspacePath) {
        const path = s.workspacePath
        await loadScan(() => backend.openWorkspace(path))
      }
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [backend, loadScan])

  // ファイルの変更を自動で反映する
  useEffect(() => {
    let unlisten: (() => void) | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    backend
      .onWorkspaceChanged(() => {
        clearTimeout(timer)
        timer = setTimeout(() => loadScan(() => backend.rescan()), 200)
      })
      .then((u) => {
        unlisten = u
      })
    return () => {
      clearTimeout(timer)
      unlisten?.()
    }
  }, [backend, loadScan])

  const saveSettings = useCallback(
    (next: Settings) => {
      settingsRef.current = next
      setSettings(next)
      backend
        .saveAppData('settings', JSON.stringify(next, null, 2))
        .catch((e) => setSaveError(String(e)))
    },
    [backend],
  )

  const commitHistory = useCallback(
    (next: HistoryData) => {
      historyRef.current = next
      setHistory(next)
      const text = serializeHistory(next)
      // 保存は順番に行い、古い内容が新しい内容を上書きしないようにする
      saveChain.current = saveChain.current
        .then(() => backend.saveAppData('history', text))
        .then(() => setSaveError(null))
        .catch((e) => setSaveError(`学習履歴を保存できませんでした: ${String(e)}`))
    },
    [backend],
  )

  const canRecord = srs !== null && historyError === null

  const onRecord = useCallback(
    (input: RecordInput): HistoryData | null => {
      if (!srs || historyError) return null
      const next = recordReview(historyRef.current, srs, { ...input, now: new Date() })
      commitHistory(next)
      return next
    },
    [srs, historyError, commitHistory],
  )

  const onAmend = useCallback(
    (id: string, grade: Grade) => {
      if (!srs || historyError) return
      commitHistory(amendLastReview(historyRef.current, srs, id, grade))
    },
    [srs, historyError, commitHistory],
  )

  /** 今日は出さない／その解除。学習履歴と FSRS のカード状態は変えない。今日保留中の ID を返す */
  const setSnoozed = useCallback(
    (id: string, on: boolean): Set<string> => {
      const now = new Date()
      const current = settingsRef.current
      const snoozed = on ? snooze(current.snoozed, id, now) : unsnooze(current.snoozed, id, now)
      saveSettings({ ...current, snoozed })
      return activeSnoozed(snoozed, now)
    },
    [saveSettings],
  )

  const chooseFolder = async () => {
    const path = await backend.pickFolder()
    if (!path) return
    saveSettings({ ...settingsRef.current, workspacePath: path })
    await loadScan(() => backend.openWorkspace(path))
  }

  // 日付が変わると保留が解けるので、描画のたびに今日の分を求める
  const snoozedIds = activeSnoozed(settings.snoozed, new Date())
  const snoozedKey = [...snoozedIds].sort().join('\n')
  // biome-ignore lint/correctness/useExhaustiveDependencies: snoozedKey が snoozedIds の中身を表す
  const rows = useMemo(
    () =>
      workspace ? buildRows(workspace.questions, workspace.excluded, history, snoozedIds) : [],
    [workspace, history, snoozedKey],
  )
  const status = workspace
    ? queueStatus(workspace.questions, history, new Date(), settings.newPerDay, snoozedIds)
    : null

  if (loading) {
    return <div className="loading">読み込み中…</div>
  }

  const nav: { view: View; label: string }[] = [
    { view: { name: 'home' }, label: 'ホーム' },
    { view: { name: 'study', session: Date.now() }, label: '学習' },
    { view: { name: 'summary' }, label: 'サマリー' },
    {
      view: { name: 'excluded' },
      label: `除外一覧${workspace ? `（${workspace.excluded.length}）` : ''}`,
    },
    { view: { name: 'settings' }, label: '設定' },
  ]

  return (
    <BackendContext.Provider value={backend}>
      <div className="app">
        <nav className="nav">
          <span className="brand">ebbmark</span>
          {nav.map((n) => (
            <button
              key={n.view.name}
              type="button"
              className={`nav-item ${view.name === n.view.name || (view.name === 'detail' && n.view.name === 'summary') ? 'active' : ''}`}
              disabled={!workspace && n.view.name !== 'home' && n.view.name !== 'settings'}
              onClick={() => setView(n.view)}
            >
              {n.label}
            </button>
          ))}
          {backend.kind === 'web' && <span className="badge badge-muted">dev:web</span>}
        </nav>

        {historyError && (
          <div className="banner banner-error">
            学習履歴を読み込めませんでした。既存の履歴を守るため、回答の記録を止めています。
            <br />
            {historyError}
            <br />
            データ領域: <span className="mono">{dataLocation}</span>
          </div>
        )}
        {saveError && <div className="banner banner-error">{saveError}</div>}
        {workspaceError && (
          <div className="banner banner-error">ワークスペースを開けません: {workspaceError}</div>
        )}

        <main className="main">
          {view.name === 'home' && (
            <section className="panel">
              <h2>ワークスペース</h2>
              <p className="mono">{workspace?.root ?? settings.workspacePath ?? '未選択'}</p>
              <div className="actions actions-left">
                <button type="button" className="btn" onClick={chooseFolder}>
                  {settings.workspacePath ? 'フォルダを変える' : 'フォルダを選ぶ'}
                </button>
              </div>
              {workspace && status && (
                <>
                  <div className="stats">
                    <div className="stat">
                      <div className="stat-value">{status.due.length}</div>
                      <div className="stat-label">期限が来た復習</div>
                    </div>
                    <div className="stat">
                      <div className="stat-value">{status.newRemaining}</div>
                      <div className="stat-label">今日の新しい問題（残り）</div>
                    </div>
                    <div className="stat">
                      <div className="stat-value">{workspace.questions.length}</div>
                      <div className="stat-label">出題できる問題</div>
                    </div>
                    <button
                      type="button"
                      className="stat stat-link"
                      onClick={() => setView({ name: 'excluded' })}
                    >
                      <div className="stat-value">{workspace.excluded.length}</div>
                      <div className="stat-label">除外した問題</div>
                    </button>
                  </div>
                  {status.snoozed > 0 && (
                    <p className="hint">
                      今日は出さない問題が {status.snoozed} 問あります。明日になると自動で戻ります。
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => setView({ name: 'summary', status: 'snoozed' })}
                      >
                        サマリーで確認・解除する
                      </button>
                    </p>
                  )}
                  {status.due.length === 0 && status.newRemaining === 0 && (
                    <p className="hint">
                      今出せる問題はありません。
                      {status.nextDueAt && `次の復習は ${formatDateTime(status.nextDueAt)} です。`}
                    </p>
                  )}
                  <div className="actions actions-left">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setView({ name: 'study', session: Date.now() })}
                    >
                      学習を始める
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {view.name === 'study' && workspace && (
            <Study
              key={view.session}
              questions={workspace.questions}
              history={history}
              newPerDay={settings.newPerDay}
              snoozed={snoozedIds}
              onSnooze={(id) => setSnoozed(id, true)}
              canRecord={canRecord}
              onRecord={onRecord}
              onAmend={onAmend}
              onExit={() => setView({ name: 'home' })}
            />
          )}

          {view.name === 'summary' && (
            <Summary
              key={view.status ?? 'all'}
              rows={rows}
              initialStatus={view.status}
              onOpen={(id) => setView({ name: 'detail', id })}
              onSnooze={setSnoozed}
            />
          )}

          {view.name === 'detail' &&
            (() => {
              const row = rows.find((r) => r.id === view.id)
              return row ? (
                <Detail
                  row={row}
                  onBack={() => setView({ name: 'summary' })}
                  onSnooze={(on) => setSnoozed(row.id, on)}
                />
              ) : (
                <section className="panel">この問題は見つかりません。</section>
              )
            })()}

          {view.name === 'excluded' && workspace && <Excluded excluded={workspace.excluded} />}

          {view.name === 'settings' && (
            <section className="panel">
              <h2>設定</h2>
              <label className="field">
                <span>1日に出す新しい問題の上限</span>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  value={settings.newPerDay}
                  onChange={(e) =>
                    saveSettings({ ...settings, newPerDay: clampNewPerDay(Number(e.target.value)) })
                  }
                />
              </label>
              <div className="field">
                <span>ワークスペース</span>
                <span className="mono">{settings.workspacePath ?? '未選択'}</span>
                <button type="button" className="btn btn-small" onClick={chooseFolder}>
                  フォルダを変える
                </button>
              </div>
              <div className="field">
                <span>学習履歴の保存先</span>
                <span className="mono">{dataLocation}</span>
              </div>
              <p className="hint">
                アプリはワークスペース内のファイルを書き換えません。学習履歴は問題の ID
                ごとに保存します。
              </p>
            </section>
          )}
        </main>
      </div>
    </BackendContext.Provider>
  )
}
