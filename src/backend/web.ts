/**
 * dev:web 用の模擬バックエンド。Vite の開発サーバー（vite-mock-backend.ts）が samples/ を返す。
 * 保存先はブラウザの localStorage。配布するアプリでは使わない。
 */
import type { ScanResult } from '../core/types'
import type { AppDataName, Backend } from './types'

const KEY = (name: AppDataName) => `ebbmark:${name}`

let notificationTimer: ReturnType<typeof setTimeout> | undefined

async function scan(): Promise<ScanResult> {
  const res = await fetch('/__mock/scan')
  if (!res.ok) throw new Error(`模擬バックエンドの走査に失敗しました: ${res.status}`)
  return res.json()
}

export const webBackend: Backend = {
  kind: 'web',
  async pickFolder() {
    return 'samples'
  },
  openWorkspace: () => scan(),
  rescan: () => scan(),
  async onWorkspaceChanged(callback) {
    const hot = import.meta.hot
    if (!hot) return () => {}
    const handler = () => callback()
    hot.on('ebbmark:workspace-changed', handler)
    return () => hot.off('ebbmark:workspace-changed', handler)
  },
  imageUrl: (relativePath) =>
    `/__mock/img/${relativePath.split('/').map(encodeURIComponent).join('/')}`,
  async loadAppData(name) {
    return localStorage.getItem(KEY(name))
  },
  async saveAppData(name, content) {
    localStorage.setItem(KEY(name), content)
  },
  async appDataLocation() {
    return 'ブラウザの localStorage（dev:web の模擬保存先）'
  },
  async copyText(text) {
    await navigator.clipboard.writeText(text)
  },
  async prepareNotifications() {
    if (typeof Notification === 'undefined') return false
    if (Notification.permission === 'granted') return true
    return (await Notification.requestPermission()) === 'granted'
  },
  async scheduleNotification(delayMs, title, body) {
    clearTimeout(notificationTimer)
    notificationTimer = setTimeout(() => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(title, { body })
      }
    }, delayMs)
  },
  async cancelNotification() {
    clearTimeout(notificationTimer)
  },
}
