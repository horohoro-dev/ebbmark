import type { Backend } from './types'

/** 実行環境に合うバックエンドを返す。dev:web（--mode web）のときだけ模擬版を使う */
export async function loadBackend(): Promise<Backend> {
  if (import.meta.env.MODE === 'web') {
    return (await import('./web')).webBackend
  }
  return (await import('./tauri')).tauriBackend
}

export type { AppDataName, Backend } from './types'
