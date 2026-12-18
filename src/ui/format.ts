const dateTime = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDateTime(date: Date | null): string {
  return date ? dateTime.format(date) : '—'
}

/** 次回の出題日時を「3 日後」「10 分後」「期限切れ」のように表す */
export function formatRelative(date: Date | null, now: Date): string {
  if (!date) return '—'
  const diff = date.getTime() - now.getTime()
  if (diff <= 0) return '出題できます'
  const min = diff / 60000
  if (min < 60) return `${Math.ceil(min)} 分後`
  const hours = min / 60
  if (hours < 24) return `${Math.round(hours)} 時間後`
  return `${Math.round(hours / 24)} 日後`
}

export function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`
}

/** 学習時間を「1時間30分」「25分」のように表す。1分に満たない時間は「1分未満」 */
export function formatDuration(ms: number): string {
  if (ms <= 0) return '0分'
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes === 0) return '1分未満'
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h === 0) return `${m}分`
  return m === 0 ? `${h}時間` : `${h}時間${m}分`
}

/** タイマーの残り時間を「24:59」「1:05:00」のように表す。秒は切り上げる */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm.padStart(2, '0')}:${ss}`
}

const timeOfDay = new Intl.DateTimeFormat('ja-JP', { hour: '2-digit', minute: '2-digit' })

export function formatTime(date: Date): string {
  return timeOfDay.format(date)
}
