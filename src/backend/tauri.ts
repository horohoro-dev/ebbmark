import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { open } from '@tauri-apps/plugin-dialog'
import { isPermissionGranted, requestPermission } from '@tauri-apps/plugin-notification'
import type { ScanResult } from '../core/types'
import type { AppDataName, Backend } from './types'

/** Rust 側の IMAGE_SCHEME と、tauri.conf.json の CSP（img-src）と一致させる */
const IMAGE_SCHEME = 'ebbimg'

export const tauriBackend: Backend = {
  kind: 'tauri',
  async pickFolder() {
    const selected = await open({
      directory: true,
      multiple: false,
      title: 'ワークスペースのフォルダを選ぶ',
    })
    return typeof selected === 'string' ? selected : null
  },
  openWorkspace: (path) => invoke<ScanResult>('open_workspace', { path }),
  rescan: () => invoke<ScanResult>('rescan_workspace'),
  async onWorkspaceChanged(callback) {
    return listen('workspace-changed', () => callback())
  },
  // OS ごとの URL の違い（macOS・Linux は ebbimg://localhost/...、Windows は http://ebbimg.localhost/...）は
  // convertFileSrc が吸収する
  imageUrl: (relativePath) => convertFileSrc(relativePath, IMAGE_SCHEME),
  loadAppData: (name: AppDataName) => invoke<string | null>('load_app_data', { name }),
  saveAppData: (name: AppDataName, content: string) =>
    invoke<void>('save_app_data', { name, content }),
  appDataLocation: () => invoke<string>('app_data_location'),
  copyText: (text) => writeText(text),
  async prepareNotifications() {
    if (await isPermissionGranted()) return true
    return (await requestPermission()) === 'granted'
  },
  // 通知は Rust 側で待って出す（ウィンドウが隠れて画面のタイマーが遅れても、時間どおりに知らせるため）
  scheduleNotification: (delayMs, title, body) =>
    invoke<void>('schedule_notification', {
      delayMs: Math.max(0, Math.round(delayMs)),
      title,
      body,
    }),
  cancelNotification: () => invoke<void>('cancel_notification'),
}
