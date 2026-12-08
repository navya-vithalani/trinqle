export type GreetingTone = 'warm' | 'playful' | 'calm' | 'direct'

export type GreetingChattiness = 'quiet' | 'normal' | 'chatty'

export type GreetingTopicKey =
  | 'timeHello'
  | 'streaksProgress'
  | 'reminders'
  | 'quotes'
  | 'qotdNudges'
  | 'cycleComments'

export interface GreetingTopics {
  timeHello: boolean
  streaksProgress: boolean
  reminders: boolean
  quotes: boolean
  qotdNudges: boolean
  cycleComments: boolean
}

export interface CustomGreetingLine {
  id: string
  text: string
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night'
  weekday?: number
}

export interface GreetingSettings {
  tone: GreetingTone
  chattiness: GreetingChattiness
  topics: GreetingTopics
  customLines: CustomGreetingLine[]
}

export const DEFAULT_GREETING_TOPICS: GreetingTopics = {
  timeHello: true,
  streaksProgress: true,
  reminders: true,
  quotes: true,
  qotdNudges: true,
  cycleComments: true,
}

export const DEFAULT_GREETING_SETTINGS: GreetingSettings = {
  tone: 'warm',
  chattiness: 'normal',
  topics: { ...DEFAULT_GREETING_TOPICS },
  customLines: [],
}

export function sanitizeGreetingSettings(raw: unknown): GreetingSettings {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<GreetingSettings>
  const tone: GreetingTone =
    obj.tone === 'playful' || obj.tone === 'calm' || obj.tone === 'direct' ? obj.tone : 'warm'
  const chattiness: GreetingChattiness =
    obj.chattiness === 'quiet' || obj.chattiness === 'chatty' ? obj.chattiness : 'normal'

  const rawTopics = (obj.topics && typeof obj.topics === 'object'
    ? obj.topics
    : {}) as Partial<GreetingTopics>
  const topics: GreetingTopics = {
    timeHello:
      typeof rawTopics.timeHello === 'boolean'
        ? rawTopics.timeHello
        : DEFAULT_GREETING_TOPICS.timeHello,
    streaksProgress:
      typeof rawTopics.streaksProgress === 'boolean'
        ? rawTopics.streaksProgress
        : DEFAULT_GREETING_TOPICS.streaksProgress,
    reminders:
      typeof rawTopics.reminders === 'boolean'
        ? rawTopics.reminders
        : DEFAULT_GREETING_TOPICS.reminders,
    quotes:
      typeof rawTopics.quotes === 'boolean'
        ? rawTopics.quotes
        : DEFAULT_GREETING_TOPICS.quotes,
    qotdNudges:
      typeof rawTopics.qotdNudges === 'boolean'
        ? rawTopics.qotdNudges
        : DEFAULT_GREETING_TOPICS.qotdNudges,
    cycleComments:
      typeof rawTopics.cycleComments === 'boolean'
        ? rawTopics.cycleComments
        : DEFAULT_GREETING_TOPICS.cycleComments,
  }

  const customLines: CustomGreetingLine[] = Array.isArray(obj.customLines)
    ? obj.customLines
        .filter((item): item is CustomGreetingLine => {
          return (
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as CustomGreetingLine).id === 'string' &&
            typeof (item as CustomGreetingLine).text === 'string' &&
            (item as CustomGreetingLine).text.trim().length > 0
          )
        })
        .slice(0, 20)
        .map((item) => ({
          id: item.id,
          text: item.text.trim().slice(0, 140),
          timeOfDay:
            item.timeOfDay === 'morning' ||
            item.timeOfDay === 'afternoon' ||
            item.timeOfDay === 'evening' ||
            item.timeOfDay === 'night'
              ? item.timeOfDay
              : undefined,
          weekday:
            typeof item.weekday === 'number' &&
            Number.isInteger(item.weekday) &&
            item.weekday >= 0 &&
            item.weekday <= 6
              ? item.weekday
              : undefined,
        }))
    : []

  return {
    tone,
    chattiness,
    topics,
    customLines,
  }
}
