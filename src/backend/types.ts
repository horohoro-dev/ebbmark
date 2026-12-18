import type { ScanResult } from '../core/types'

/** アプリのデータ領域に保存するデータの名前。Rust 側の ALLOWED_NAMES と一致させる */
export type AppDataName = 'settings' | 'history' | 'study_time'

/**
 * 画面からワークスペースと保存領域へアクセスするための境界。
 * Tauri 版（tauri.ts）と、dev:web 用の模擬版（web.ts）がある。
 * ワークスペースへ書き込む操作は持たない。
 */
export interface Backend {
  readonly kind: 'tauri' | 'web'
  /** フォルダ選択ダイアログを開く。キャンセルなら null */
  pickFolder(): Promise<string | null>
  /** フォルダをワークスペースとして開き、監視を始め、走査結果を返す */
  openWorkspace(path: string): Promise<ScanResult>
  /** 開いているワークスペースを走査し直す */
  rescan(): Promise<ScanResult>
  /** ワークスペースのファイルが変わったときに呼ばれる。返り値で購読をやめる */
  onWorkspaceChanged(callback: () => void): Promise<() => void>
  /** ワークスペースからの相対パスの画像を表示する URL */
  imageUrl(relativePath: string): string
  loadAppData(name: AppDataName): Promise<string | null>
  saveAppData(name: AppDataName, content: string): Promise<void>
  /** データ領域の場所（表示用） */
  appDataLocation(): Promise<string>
  copyText(text: string): Promise<void>
  /** OS の通知を使えるようにする（必要なら許可を求める）。使えれば true */
  prepareNotifications(): Promise<boolean>
  /** delayMs ミリ秒後に通知を出すよう予約する。前の予約は取り消す */
  scheduleNotification(delayMs: number, title: string, body: string): Promise<void>
  /** 予約した通知を取り消す */
  cancelNotification(): Promise<void>
}
