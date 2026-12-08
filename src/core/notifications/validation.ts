import { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs } from './types.js'

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const YYYYMMDD_RE = /^\d{4}-\d{2}-\d{2}$/

export interface ValidationFailure {
  ok: false
  error: string
}

export interface ValidationSuccess<T> {
  ok: true
  value: T
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure

/**
 * Strictly parses and whitelists NotificationPrefs fields (no arbitrary object spreading).
 */
export function sanitizeNotificationPrefs(
  raw: unknown,
  options: { partial?: boolean } = {}
): ValidationResult<Partial<NotificationPrefs>> {
  if (raw === undefined) {
    if (options.partial) {
      return { ok: false, error: 'Missing notification preferences' }
    }
    return { ok: true, value: { ...DEFAULT_NOTIFICATION_PREFS } }
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Notification preferences must be an object' }
  }

  const input = raw as Record<string, unknown>
  const out: Partial<NotificationPrefs> = {}

  if ('dailyReminder' in input && input.dailyReminder !== undefined) {
    if (typeof input.dailyReminder !== 'boolean') {
      return { ok: false, error: 'dailyReminder must be a boolean' }
    }
    out.dailyReminder = input.dailyReminder
  } else if (!options.partial) {
    out.dailyReminder = DEFAULT_NOTIFICATION_PREFS.dailyReminder
  }

  if ('dailyReminderTime' in input && input.dailyReminderTime !== undefined) {
    if (typeof input.dailyReminderTime !== 'string' || !HHMM_RE.test(input.dailyReminderTime)) {
      return { ok: false, error: 'dailyReminderTime must be HH:MM' }
    }
    out.dailyReminderTime = input.dailyReminderTime
  } else if (!options.partial) {
    out.dailyReminderTime = DEFAULT_NOTIFICATION_PREFS.dailyReminderTime
  }

  if ('mondayInsights' in input && input.mondayInsights !== undefined) {
    if (typeof input.mondayInsights !== 'boolean') {
      return { ok: false, error: 'mondayInsights must be a boolean' }
    }
    out.mondayInsights = input.mondayInsights
  } else if (!options.partial) {
    out.mondayInsights = DEFAULT_NOTIFICATION_PREFS.mondayInsights
  }

  if ('mondayInsightsTime' in input && input.mondayInsightsTime !== undefined) {
    if (typeof input.mondayInsightsTime !== 'string' || !HHMM_RE.test(input.mondayInsightsTime)) {
      return { ok: false, error: 'mondayInsightsTime must be HH:MM' }
    }
    out.mondayInsightsTime = input.mondayInsightsTime
  } else if (!options.partial) {
    out.mondayInsightsTime = DEFAULT_NOTIFICATION_PREFS.mondayInsightsTime
  }

  if ('chapterEnding' in input && input.chapterEnding !== undefined) {
    if (typeof input.chapterEnding !== 'boolean') {
      return { ok: false, error: 'chapterEnding must be a boolean' }
    }
    out.chapterEnding = input.chapterEnding
  } else if (!options.partial) {
    out.chapterEnding = DEFAULT_NOTIFICATION_PREFS.chapterEnding
  }

  if ('chapterPlannedEndDate' in input && input.chapterPlannedEndDate !== undefined) {
    if (input.chapterPlannedEndDate === '') {
      out.chapterPlannedEndDate = undefined
    } else if (
      typeof input.chapterPlannedEndDate !== 'string' ||
      !YYYYMMDD_RE.test(input.chapterPlannedEndDate)
    ) {
      return { ok: false, error: 'chapterPlannedEndDate must be YYYY-MM-DD' }
    } else {
      out.chapterPlannedEndDate = input.chapterPlannedEndDate
    }
  }

  if ('ceremonyReminder' in input && input.ceremonyReminder !== undefined) {
    if (typeof input.ceremonyReminder !== 'boolean') {
      return { ok: false, error: 'ceremonyReminder must be a boolean' }
    }
    out.ceremonyReminder = input.ceremonyReminder
  } else if (!options.partial) {
    out.ceremonyReminder = DEFAULT_NOTIFICATION_PREFS.ceremonyReminder
  }

  if ('ceremonyTime' in input && input.ceremonyTime !== undefined) {
    if (typeof input.ceremonyTime !== 'string' || !HHMM_RE.test(input.ceremonyTime)) {
      return { ok: false, error: 'ceremonyTime must be HH:MM' }
    }
    out.ceremonyTime = input.ceremonyTime
  } else if (!options.partial) {
    out.ceremonyTime = DEFAULT_NOTIFICATION_PREFS.ceremonyTime
  }

  if ('ceremonyTargetDate' in input && input.ceremonyTargetDate !== undefined) {
    if (input.ceremonyTargetDate === '') {
      out.ceremonyTargetDate = ''
    } else if (
      typeof input.ceremonyTargetDate !== 'string' ||
      !YYYYMMDD_RE.test(input.ceremonyTargetDate)
    ) {
      return { ok: false, error: 'ceremonyTargetDate must be YYYY-MM-DD' }
    } else {
      out.ceremonyTargetDate = input.ceremonyTargetDate
    }
  }

  if ('qotdReminder' in input && input.qotdReminder !== undefined) {
    if (typeof input.qotdReminder !== 'boolean') {
      return { ok: false, error: 'qotdReminder must be a boolean' }
    }
    out.qotdReminder = input.qotdReminder
  } else if (!options.partial) {
    out.qotdReminder = DEFAULT_NOTIFICATION_PREFS.qotdReminder
  }

  if ('qotdReminderTime' in input && input.qotdReminderTime !== undefined) {
    if (typeof input.qotdReminderTime !== 'string' || !HHMM_RE.test(input.qotdReminderTime)) {
      return { ok: false, error: 'qotdReminderTime must be HH:MM' }
    }
    out.qotdReminderTime = input.qotdReminderTime
  } else if (!options.partial) {
    out.qotdReminderTime = DEFAULT_NOTIFICATION_PREFS.qotdReminderTime
  }

  if (options.partial && Object.keys(out).length === 0) {
    return { ok: false, error: 'No recognized preference fields provided' }
  }

  return { ok: true, value: out }
}
