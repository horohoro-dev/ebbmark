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
