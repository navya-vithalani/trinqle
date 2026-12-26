import type { IconKey, ThemeTokens } from './types'

export const DEFAULT_THEME_SPACE: ThemeTokens['space'] = {
  s2: '2px',
  s4: '4px',
  s8: '8px',
  s12: '12px',
  s16: '16px',
  s24: '24px',
  s32: '32px',
}

export const DEFAULT_THEME_TYPE_SCALE: Pick<
  ThemeTokens['type'],
  'sizeS' | 'sizeM' | 'sizeL' | 'sizeXL' | 'weightNormal' | 'weightMedium' | 'weightBold'
> = {
  sizeS: '0.8125rem',
  sizeM: '0.9375rem',
  sizeL: '1.125rem',
  sizeXL: '1.375rem',
  weightNormal: '400',
  weightMedium: '600',
  weightBold: '700',
}

export const DEFAULT_THEME_ICON_SET: Record<IconKey, string> = {
  home: 'Home',
  dashboard: 'LayoutDashboard',
  insights: 'Sparkles',
  archive: 'BookOpen',
  profile: 'User',
  plus: 'Plus',
  edit: 'Pencil',
  delete: 'Trash2',
  search: 'Search',
  'chevron-left': 'ChevronLeft',
  'chevron-right': 'ChevronRight',
  settings: 'Settings',
  star: 'Star',
  calendar: 'Calendar',
  check: 'Check',
  x: 'X',
  moon: 'Moon',
  sun: 'Sun',
  sparkles: 'Sparkles',
  'book-open': 'BookOpen',
  'file-text': 'FileText',
  clock: 'Clock',
  heart: 'Heart',
  activity: 'Activity',
  share: 'Share2',
  download: 'Download',
  upload: 'Upload',
}

export function createThemeIconSet(overrides?: Partial<Record<IconKey, string>>): Record<IconKey, string> {
  return overrides ? { ...DEFAULT_THEME_ICON_SET, ...overrides } : { ...DEFAULT_THEME_ICON_SET }
}
