import { DEFAULT_POMODORO, normalizePomodoro, type PomodoroSettings } from './pomodoro'
import { parseSnoozed, type Snoozed } from './snooze'

/**
 * 設定。アプリのデータ領域の settings.json に保存する。
 * 項目を足すときは、古い設定（項目がない）を読んだら既定値になるようにする。
 */
export interface Settings {
  version: 1
  /** ワークスペースの絶対パス。未選択なら null */
  workspacePath: string | null
  /** 1日に出す新しい問題の上限 */
  newPerDay: number
  /** 今日は出さない問題（ID → 保留した日）。翌日には自動で解除される */
  snoozed: Snoozed
  /** ポモドーロタイマーの設定 */
  pomodoro: PomodoroSettings
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  workspacePath: null,
  newPerDay: 20,
  snoozed: {},
  pomodoro: DEFAULT_POMODORO,
}
export const NEW_PER_DAY_MAX = 9999

export function clampNewPerDay(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS.newPerDay
  return Math.min(NEW_PER_DAY_MAX, Math.max(0, Math.floor(value)))
}

/** 保存されていた設定を読む。壊れていれば既定値に戻す（設定は失っても学習履歴には影響しない） */
export function parseSettings(json: string | null): Settings {
  if (!json) return { ...DEFAULT_SETTINGS }
  try {
    const raw = JSON.parse(json) as Partial<Settings>
    return {
      version: 1,
      workspacePath: typeof raw.workspacePath === 'string' ? raw.workspacePath : null,
      newPerDay:
        typeof raw.newPerDay === 'number'
          ? clampNewPerDay(raw.newPerDay)
          : DEFAULT_SETTINGS.newPerDay,
      snoozed: parseSnoozed(raw.snoozed),
      pomodoro: normalizePomodoro(raw.pomodoro),
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}
