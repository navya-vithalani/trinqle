/**
 * Converts HH:mm to minutes from midnight (0 to 1439).
 */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/**
 * Converts minutes from midnight to HH:mm string.
 */
export function minutesToTime(totalMin: number): string {
  const normalized = ((totalMin % 1440) + 1440) % 1440
  const h = Math.floor(normalized / 60)
  const m = normalized % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Formats 24h HH:mm to friendly 12h display (e.g. "11:00 PM").
 */
export function formatTime12h(t: string): string {
  const [hStr, mStr] = t.split(':')
  let h = parseInt(hStr, 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${h}:${mStr} ${ampm}`
}

/**
 * Calculates duration in minutes and whether midnight is crossed.
 */
export function calculateTimeRangeDuration(
  start: string,
  end: string,
  startDayOffset: number = 0,
  _endDayOffset: number = 0
): { durationMinutes: number; crossesMidnight: boolean } {
  const sMin = timeToMinutes(start)
  const eMin = timeToMinutes(end)
  let diff = eMin - sMin
  let crossesMidnight = false

  if (startDayOffset < 0) {
    diff = 1440 - sMin + eMin
    crossesMidnight = true
  } else if (diff <= 0) {
    diff += 1440
    crossesMidnight = true
  }

  return { durationMinutes: Math.max(0, diff), crossesMidnight }
}

export function formatMinutesToHours(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}
