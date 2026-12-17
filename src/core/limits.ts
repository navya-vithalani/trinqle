/**
 * Central character limits for all open text fields.
 * Shared by UI inputs, repository writes, and form-pack / ZIP validators.
 */
/**
 * Maximum number of charts that can be pinned to the Home carousel.
 */
export const MAX_HOME_CHARTS = 5

export const LIMITS = {
  DAY_TITLE: 80,
  DAY_HIGHLIGHTS: 5000,
  SHORT_TEXT: 500,
  LONG_TEXT: 5000,
  CHAPTER_NAME: 60,
  CHAPTER_SUMMARY: 5000,
  QUESTION_LABEL: 100,
  PART_LABEL: 60,
  SECTION_NAME: 60,
  JAR_DESCRIPTION: 300,
  LIBRARY_NAME: 60,
  LIBRARY_ITEM_NAME: 60,
  USER_NAME: 60,
  REFLECTION_TITLE: 80,
  REFLECTION_TEXT: 1500,
  MAX_REFLECTION_BLOCKS: 30,
  BACK_COVER_TEXT: 400,
  UNIT_LABEL: 30,
  STICKER_NAME: 32,
} as const

export function clampText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value
  return value.slice(0, maxLength)
}
