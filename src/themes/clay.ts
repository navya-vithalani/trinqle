import type { IconKey, Theme, ThemeTokens } from './types'

const clayBaseShapeAndMotion: Pick<ThemeTokens, 'shape' | 'type' | 'space' | 'motion'> = {
  shape: {
    radiusS: '10px',
    radiusM: '18px',
    radiusL: '28px',
    radiusPill: '20px',
    borderW: '2.5px',
    buttonShape: 'rounded-2xl',
  },
  type: {
    fontBody: "'Comfortaa', 'Fredoka', system-ui, sans-serif",
    fontDisplay: "'Comfortaa', 'Fredoka', system-ui, sans-serif",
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

const clayBaseColors = {
  accent: '#bd5222', // warm baked terracotta (>= 4.5:1 on white)
  accent2: '#dba874', // toasted almond
  accent3: '#bf8152', // warm caramel
  accent4: '#e8c497', // golden biscuit
  success: '#2d6a3e', // matcha (>= 4.5:1 on ivory)
  warn: '#9c5c00', // warm toasted honey (>= 4.5:1 on ivory)
  danger: '#b32d27', // baked berry (>= 4.5:1 on ivory)
  star: '#d48d28',
  chart1: '#c95e2d',
  chart2: '#dba874',
  chart3: '#bf8152',
  chart4: '#e8c497',
  chart5: '#d48d28',
  chart6: '#7ea872',
  chart7: '#9c7359',
  chart8: '#d6a06e',
}

const clayLightTokens: ThemeTokens = {
  ...clayBaseShapeAndMotion,
  color: {
    ...clayBaseColors,
    bg: '#f9f4ed', // warm biscuit dough
    surface: '#fffefc',
    ink: '#3d2b22', // baked chocolate (contrast > 10:1)
    inkSoft: '#785f4e', // warm mocha (contrast > 5.5:1)
    muted: '#785f4e',
    onAccent: '#ffffff',
    onInk: '#fffefc',
    onSuccess: '#ffffff',
    onWarn: '#ffffff',
    onDanger: '#ffffff',
    line: '#e6d6c4',
  },
  depth: {
    shadowCard: 'inset 0 2px 4px rgba(255, 255, 255, 0.7), inset 0 -3px 6px rgba(0, 0, 0, 0.06), 0 8px 18px rgba(70, 45, 30, 0.1)',
    shadowButton: 'inset 0 2px 3px rgba(255, 255, 255, 0.4), inset 0 -3px 4px rgba(0, 0, 0, 0.2), 0 5px 10px rgba(140, 65, 30, 0.25)',
    shadowPressed: 'inset 0 3px 6px rgba(0, 0, 0, 0.3), 0 1px 2px rgba(140, 65, 30, 0.15)',
  },
}

const clayDarkTokens: ThemeTokens = {
  ...clayBaseShapeAndMotion,
  color: {
    ...clayBaseColors,
    bg: '#241a15', // dark roast espresso
    surface: '#33241d',
    ink: '#fdf7f2', // crisp oat milk (contrast > 12:1)
    inkSoft: '#c4aea0', // warm cream (contrast > 5.5:1)
    muted: '#c4aea0',
    onAccent: '#241a15',
    onInk: '#241a15',
    onSuccess: '#241a15',
    onWarn: '#241a15',
    onDanger: '#241a15',
    line: '#4a372c',
    accent: '#e67d47',
    success: '#7bc47f',
    warn: '#f0b254',
    danger: '#f27972',
    star: '#e8a642',
  },
  depth: {
    shadowCard: '0 6px 0 #4a372c',
    shadowButton: '0 4px 0 #b35626',
    shadowPressed: '0 1px 0 #b35626',
  },
}

const clayIconSet: Record<IconKey, string> = {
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

export const clayLightTheme: Theme = {
  id: 'clay-light',
  name: 'Clay Light',
  isDark: false,
  tokens: clayLightTokens,
  iconSet: clayIconSet,
  book: {
    coverGradients: ['#c95e2d', '#e8c497'],
    coverInk: '#fffaf3',
    coverSubInk: 'rgba(255, 250, 243, 0.85)',
    spineColor: '#9c431b',
    coverPatternCss:
      'radial-gradient(rgba(255, 250, 243, 0.2) 1.5px, transparent 1.5px), radial-gradient(rgba(156, 67, 27, 0.16) 2px, transparent 2px)',
    coverPatternSize: '26px 26px',
    shapes: ['pebble', 'arch'],
    pattern: 'dots',
    pageBg: '#fffaf3',
    pagePatternCss: 'radial-gradient(rgba(120, 95, 78, 0.08) 1px, transparent 1px)',
    pagePatternSize: '20px 20px',
    borderStyle: '2px solid #e6d6c4',
    accentBorder: '#c95e2d',
    texture: 'warm-paper',
    fontTitle: clayBaseShapeAndMotion.type.fontDisplay,
    fontBody: clayBaseShapeAndMotion.type.fontBody,
  },
}

export const clayDarkTheme: Theme = {
  id: 'clay-dark',
  name: 'Clay Dark',
  isDark: true,
  tokens: clayDarkTokens,
  iconSet: clayIconSet,
  book: {
    coverGradients: ['#3d2419', '#c95e2d'],
    coverInk: '#fdf7f2',
    coverSubInk: 'rgba(253, 247, 242, 0.8)',
    spineColor: '#24140d',
    coverPatternCss:
      'radial-gradient(rgba(232, 196, 151, 0.18) 1.5px, transparent 1.5px), repeating-linear-gradient(135deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px)',
    coverPatternSize: '24px 24px',
    shapes: ['pebble', 'arch'],
    pattern: 'dots',
    pageBg: '#2b1e18',
    pagePatternCss: 'radial-gradient(rgba(230, 125, 71, 0.09) 1px, transparent 1px)',
    pagePatternSize: '22px 22px',
    borderStyle: '2px solid #594133',
    accentBorder: '#e67d47',
    texture: 'roasted-linen',
    fontTitle: clayBaseShapeAndMotion.type.fontDisplay,
    fontBody: clayBaseShapeAndMotion.type.fontBody,
  },
}
