export interface NotificationPrefs {
  dailyReminder: boolean // whether daily evening reminder is enabled
  dailyReminderTime: string // HH:mm e.g. "21:00" (9:00 PM)
  mondayInsights: boolean // whether Monday morning insights ready alert is enabled
  mondayInsightsTime: string // HH:mm e.g. "09:00" (9:00 AM)
  chapterEnding: boolean // whether chapter ending alert (T-2/T-1) is enabled
  chapterPlannedEndDate?: string // YYYY-MM-DD planned end of the active chapter
  ceremonyReminder?: boolean // whether one-off closing ceremony alert is enabled
  ceremonyTime?: string // HH:mm e.g. "09:00"
  ceremonyTargetDate?: string // YYYY-MM-DD exact calendar date for the active chapter ceremony
  qotdReminder?: boolean // whether daily QOTD reminder is enabled
  qotdReminderTime?: string // HH:mm e.g. "20:00"
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  dailyReminder: true,
  dailyReminderTime: '21:00',
  mondayInsights: true,
  mondayInsightsTime: '09:00',
  chapterEnding: true,
  ceremonyReminder: true,
  ceremonyTime: '09:00',
  qotdReminder: false,
  qotdReminderTime: '20:00',
}
