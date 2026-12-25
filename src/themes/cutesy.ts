import type { IconKey, Theme, ThemeTokens } from './types'

const cutesyBaseShapeAndMotion: Pick<ThemeTokens, 'shape' | 'type' | 'space' | 'motion'> = {
  shape: {
    radiusS: '8px',
    radiusM: '14px',
    radiusL: '24px',
    radiusPill: '9999px',
    borderW: '2px',
    buttonShape: 'pill',
  },
  type: {
    fontBody: "'Fredoka', system-ui, sans-serif",
    fontDisplay: "'Fredoka', system-ui, sans-serif",
    sizeS: '0.8125rem',
    sizeM: '0.9375rem',
    sizeL: '1.125rem',
    sizeXL: '1.375rem',
    weightNormal: '400',
    weightMedium: '500',
    weightBold: '600',
  },
  space: {
    s2: '2px',
    s4: '4px',
    s8: '8px',
    s12: '12px',
    s16: '16px',
    s24: '24px',
    s32: '32px',
  },
  motion: {
    easeBounce: 'cubic-bezier(0.3, 1.6, 0.5, 1)',
    easeSoft: 'cubic-bezier(0.25, 1, 0.5, 1)',
    durFast: '150ms',
    durMed: '300ms',
    durSlow: '600ms',
    entranceStyle: 'bouncy-pop',
  },
}

const cutesyBaseColors = {
  accent: '#c2436e', // warm pink (>= 4.5:1 on white)
  accent2: '#48a885', // mint
  accent3: '#906fc9', // lavender
  accent4: '#e0833a', // peach
  success: '#237556', // mint leaf (>= 4.5:1 on light rose/white)
  warn: '#9c5800', // warm marigold (>= 4.5:1 on light rose/white)
  danger: '#b8253c', // berry coral (>= 4.5:1 on light rose/white)
  star: '#e09a24',
  chart1: '#e0678f',
  chart2: '#48a885',
  chart3: '#906fc9',
  chart4: '#e0833a',
  chart5: '#e09a24',
  chart6: '#58a892',
  chart7: '#b58ae0',
  chart8: '#8590e8',
}

const cutesyLightTokens: ThemeTokens = {
  ...cutesyBaseShapeAndMotion,
  color: {
    ...cutesyBaseColors,
    bg: '#fff3f6',
    surface: '#ffffff',
    ink: '#523a48', // high contrast ink (> 8:1)
    inkSoft: '#7a5d6f', // readable soft ink (>= 4.5:1)
    muted: '#7a5d6f',
    onAccent: '#ffffff',
    onInk: '#ffffff',
    onSuccess: '#ffffff',
    onWarn: '#ffffff',
    onDanger: '#ffffff',
    line: '#f6dfe7',
  },
  depth: {
    shadowCard: '0 6px 0 #f6dfe7',
    shadowButton: '0 4px 0 #c44f74',
    shadowPressed: '0 1px 0 #c44f74',
  },
}

const cutesyDarkTokens: ThemeTokens = {
  ...cutesyBaseShapeAndMotion,
  color: {
    ...cutesyBaseColors,
    bg: '#1e1422',
    surface: '#2c1e33',
    ink: '#fdf2f7', // high contrast (> 13:1)
    inkSoft: '#c6a8ba', // readable (> 5.5:1)
    muted: '#c6a8ba',
    onAccent: '#1e1422',
    onInk: '#1e1422',
    onSuccess: '#1e1422',
    onWarn: '#1e1422',
    onDanger: '#1e1422',
    line: '#432f4e',
    accent: '#ff8fb1',
    accent2: '#9fe3c8',
    accent3: '#c9b3f5',
    accent4: '#ffd2b0',
    success: '#5cd1a3',
    warn: '#f2b149',
    danger: '#ff7084',
    star: '#ffc166',
  },
  depth: {
    shadowCard: '0 6px 0 #432f4e',
    shadowButton: '0 4px 0 #d45980',
    shadowPressed: '0 1px 0 #d45980',
  },
}

const cutesyIconSet: Record<IconKey, string> = {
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

export const cutesyLightTheme: Theme = {
  id: 'cutesy-light',
  name: 'Cutesy Light',
  isDark: false,
  tokens: cutesyLightTokens,
  iconSet: cutesyIconSet,
  book: {
    coverGradients: ['#e87ca0', '#f8d3e3'],
    coverInk: '#4c2639',
    coverSubInk: 'rgba(76, 38, 57, 0.78)',
    spineColor: '#cf5a83',
    coverPatternCss:
      'radial-gradient(rgba(255, 255, 255, 0.45) 1.8px, transparent 1.8px), radial-gradient(rgba(255, 255, 255, 0.25) 3px, transparent 3px)',
    coverPatternSize: '28px 28px',
    shapes: ['cloud', 'sparkle'],
    pattern: 'stars',
    pageBg: '#fff8fb',
    pagePatternCss: 'radial-gradient(rgba(224, 103, 143, 0.08) 1.2px, transparent 1.2px)',
    pagePatternSize: '22px 22px',
    borderStyle: '2px dashed #f0c2d5',
    accentBorder: '#e0678f',
    texture: 'pastel-stationary',
    fontTitle: cutesyBaseShapeAndMotion.type.fontDisplay,
    fontBody: cutesyBaseShapeAndMotion.type.fontBody,
  },
}

export const cutesyDarkTheme: Theme = {
  id: 'cutesy-dark',
  name: 'Cutesy Dark',
  isDark: true,
  tokens: cutesyDarkTokens,
  iconSet: cutesyIconSet,
  book: {
    coverGradients: ['#3c2238', '#835dbb'],
    coverInk: '#fdf2f8',
    coverSubInk: 'rgba(253, 242, 248, 0.78)',
    spineColor: '#291526',
    coverPatternCss:
      'radial-gradient(rgba(255, 214, 234, 0.26) 1.5px, transparent 1.5px), radial-gradient(rgba(196, 181, 253, 0.2) 1px, transparent 1px)',
    coverPatternSize: '26px 26px',
    shapes: ['moon', 'sparkle'],
    pattern: 'stars',
    pageBg: '#221726',
    pagePatternCss: 'radial-gradient(rgba(244, 154, 184, 0.08) 1px, transparent 1px)',
    pagePatternSize: '22px 22px',
    borderStyle: '2px dashed #5d3e66',
    accentBorder: '#f48fb1',
    texture: 'starlight-velvet',
    fontTitle: cutesyBaseShapeAndMotion.type.fontDisplay,
    fontBody: cutesyBaseShapeAndMotion.type.fontBody,
  },
}
