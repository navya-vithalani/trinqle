import type { BookOverviewStatKey, Day, DayRating, QotdEntry } from '../legacy/types'
import { DEFAULT_CHAPTER_OVERVIEW_STATS } from '../legacy/types'
import { DAY_RATING_LABELS } from './colors'
import { calculateDayRatingStats } from './metrics/calculator'
import { addDays } from './logicalDay'

export const BOOK_OVERVIEW_STAT_OPTIONS: ReadonlyArray<{
  key: BookOverviewStatKey
  label: string
}> = [
  { key: 'days_filled', label: 'Days filled' },
  { key: 'completion', label: 'Completion' },
  { key: 'average_rating', label: 'Average day rating' },
  { key: 'rating_counts', label: 'Days per rating' },
  { key: 'longest_streak', label: 'Longest streak' },
  { key: 'highlights_written', label: 'Highlights written' },
  { key: 'qotd_answered', label: 'QOTD answered' },
  { key: 'photos_added', label: 'Photos added' },
]

export const DEFAULT_OVERVIEW_STAT_KEYS: readonly BookOverviewStatKey[] =
  DEFAULT_CHAPTER_OVERVIEW_STATS

function hashStringSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function seededRankHash(seed: string, key: string): number {
  return hashStringSeed(`${seed}::${key}`)
}

export function computeBestWorstPicks(
  chapterId: string,
  days: Array<Pick<Day, 'date' | 'dayRating' | 'deletedAt'>>,
  chosen?: { best: string[]; worst: string[] }
): { best: string[]; worst: string[] } | null {
  const rated = days.filter(
    (day) => !day.deletedAt && day.dayRating !== undefined && day.dayRating !== 3
  )
  if (rated.length < 4) return null

  const rank = (rating: number, date: string) => seededRankHash(chapterId, `${rating}:${date}`)
  const byRating = (rating: number) =>
    rated
      .filter((day) => day.dayRating === rating)
      .sort((a, b) => rank(rating, a.date) - rank(rating, b.date))
      .map((day) => day.date)
  const choose = (primary: number, fallback: number, selected?: string[]) => {
    const candidates = [...byRating(primary), ...byRating(fallback)]
    return selected
      ? selected.filter((date) => candidates.includes(date)).slice(0, 4)
      : candidates.slice(0, 4)
  }

  return {
    best: choose(5, 4, chosen?.best),
    worst: choose(1, 2, chosen?.worst),
  }
}

export function computeSelectedOverviewStats(params: {
  keys: BookOverviewStatKey[]
  days: Day[]
  totalDays: number
  qotdEntries: QotdEntry[]
  photosCount: number
}): Array<{ key: BookOverviewStatKey; label: string; value: string }> {
  const { keys, days, totalDays, qotdEntries, photosCount } = params
  const activeDays = days.filter((day) => !day.deletedAt).sort((a, b) => a.date.localeCompare(b.date))
  const ratingStats = calculateDayRatingStats(activeDays)
  let longestStreak = 0
  let streak = 0
  let previousDate: string | null = null
  for (const day of activeDays) {
    streak = previousDate && addDays(previousDate, 1) === day.date ? streak + 1 : 1
    longestStreak = Math.max(longestStreak, streak)
    previousDate = day.date
  }
  const values: Record<BookOverviewStatKey, string> = {
    days_filled: `${activeDays.length}`,
    completion: `${totalDays > 0 ? Math.round((activeDays.length / totalDays) * 100) : 0}%`,
    average_rating: ratingStats.totalRatedDays
      ? `${ratingStats.avgRating.toFixed(1)} / 5`
      : '—',
    rating_counts: ([5, 4, 3, 2, 1] as DayRating[])
      .map((rating) => `${DAY_RATING_LABELS[rating]} ${ratingStats.counts[rating]}`)
      .join(' · '),
    longest_streak: `${longestStreak} day${longestStreak === 1 ? '' : 's'}`,
    highlights_written: `${activeDays.filter((day) => Boolean(day.highlights?.trim())).length}`,
    qotd_answered: `${qotdEntries.filter((entry) => Boolean(entry.answer?.trim())).length}`,
    photos_added: `${photosCount}`,
  }
  const labels = new Map(BOOK_OVERVIEW_STAT_OPTIONS.map((option) => [option.key, option.label]))
  return keys.slice(0, 6).map((key) => ({ key, label: labels.get(key) || key, value: values[key] }))
}
