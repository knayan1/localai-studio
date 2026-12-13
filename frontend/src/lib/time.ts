/** Browser clock as an ISO string with the local UTC offset, e.g. 2026-12-12T16:30:00+05:30 */
export function localIso(): string {
  const d = new Date()
  const offset = -d.getTimezoneOffset()
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0')
  const shifted = new Date(d.getTime() + offset * 60000).toISOString().slice(0, 19)
  const sign = offset >= 0 ? '+' : '-'
  return `${shifted}${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`
}
