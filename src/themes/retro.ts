import type { Theme, ThemeTokens } from './types'

const retroTokens: ThemeTokens = {
  color: {
    bg: '#e8e4d9', // classic 90s PC putty beige
    surface: '#f4f0e6',
    ink: '#1a1a1a', // mechanical ink (> 12:1)
    inkSoft: '#5a5750', // readable (> 4.8:1)
    line: '#c5c0b4',
    accent: '#008080', // classic Windows 95 teal
    accent2: '#800080', // retro vapor purple
    accent3: '#d96b00', // phosphor amber
    accent4: '#8b4513', // cassette brown
    success: '#008000',
    warn: '#b86200',
    danger: '#c00000',
    star: '#d98b00',
    chart1: '#008080',
    chart2: '#800080',
    chart3: '#d96b00',
    chart4: '#8b4513',
    chart5: '#005580',
    chart6: '#008040',
    chart7: '#993366',
    chart8: '#666699',
  },
  shape: {
    radiusS: '2px',
    radiusM: '4px',
    radiusL: '6px',
    radiusPill: '4px',
    borderW: '2px',
    buttonShape: 'rectangle',
  },
  depth: {
    shadowCard: 'inset 1px 1px 0px #ffffff, inset -1px -1px 0px #808080, 2px 2px 0px #1a1a1a',
    shadowButton: 'inset 1.5px 1.5px 0px #ffffff, inset -1.5px -1.5px 0px #505050, 2px 2px 0px #000000',
    shadowPressed: 'inset 1.5px 1.5px 0px #505050, inset -1.5px -1.5px 0px #ffffff, 0px 0px 0px #000000',
  },
  type: {
    fontBody: "ui-monospace, 'Courier New', Courier, monospace",
    fontDisplay: "ui-monospace, 'Courier New', Courier, monospace",
    sizeS: '0.8125rem',
    sizeM: '0.9375rem',
    sizeL: '1.125rem',
    sizeXL: '1.375rem',
    weightNormal: '400',
    weightMedium: '600',
    weightBold: '700',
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
    easeBounce: 'steps(4, jump-end)',
    easeSoft: 'linear',
    durFast: '80ms',
    durMed: '160ms',
    durSlow: '320ms',
    entranceStyle: 'snap',
  },
}

export const retroTheme: Theme = {
  id: 'retro',
  name: 'Retro',
  isDark: false,
  tokens: retroTokens,
  iconSet: {
    home: 'Monitor',
    dashboard: 'Terminal',
    insights: 'Radio',
    archive: 'HardDrive',
    profile: 'Cpu',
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
  },
  book: {
    coverGradients: ['#008080', '#38516d'],
    coverInk: '#f4f0e6',
    coverSubInk: 'rgba(244, 240, 230, 0.85)',
    spineColor: '#1e323c',
    coverPatternCss:
      'linear-gradient(45deg, rgba(255, 255, 255, 0.07) 25%, transparent 25%, transparent 75%, rgba(255, 255, 255, 0.07) 75%), linear-gradient(45deg, rgba(0, 0, 0, 0.07) 25%, transparent 25%, transparent 75%, rgba(0, 0, 0, 0.07) 75%)',
    coverPatternSize: '16px 16px',
    shapes: ['pixel-window', 'bevel'],
    pattern: 'grid',
    pageBg: '#f4f0e6',
    pagePatternCss:
      'linear-gradient(to right, rgba(128, 128, 128, 0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(128, 128, 128, 0.07) 1px, transparent 1px)',
    pagePatternSize: '16px 16px',
    borderStyle: '2px outset #c5c0b4',
    accentBorder: '#008080',
    texture: 'putty-mesh',
    fontTitle: retroTokens.type.fontDisplay,
    fontBody: retroTokens.type.fontBody,
  },
}
