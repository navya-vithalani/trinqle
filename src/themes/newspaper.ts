import type { Theme, ThemeTokens } from './types'

const newspaperTokens: ThemeTokens = {
  color: {
    bg: '#f5efe4', // morning newsprint paper
    surface: '#faf7f0',
    ink: '#1a1918', // rich printer carbon ink (> 14:1)
    inkSoft: '#5c5750', // editorial subhead ink (> 5.2:1)
    muted: '#5c5750',
    onAccent: '#ffffff',
    onInk: '#faf7f0',
    onSuccess: '#ffffff',
    onWarn: '#ffffff',
    onDanger: '#ffffff',
    line: '#2b2926', // crisp broadsheet rule lines
    accent: '#8b1e0f', // editorial red headline stamp
    accent2: '#1f4863', // daily press blue
    accent3: '#5a3d28', // sepia archival brown
    accent4: '#4a5240', // typeset olive
    success: '#1d5e37',
    warn: '#8a5200',
    danger: '#b42318',
    star: '#8b1e0f',
    chart1: '#1a1918',
    chart2: '#8b1e0f',
    chart3: '#1f4863',
    chart4: '#5a3d28',
    chart5: '#4a5240',
    chart6: '#5c5750',
    chart7: '#754029',
    chart8: '#2c4b5c',
  },
  shape: {
    radiusS: '0px',
    radiusM: '0px',
    radiusL: '0px', // authentic broadsheet corners
    radiusPill: '0px',
    borderW: '1.5px',
    buttonShape: 'rectangle',
  },
  depth: {
    shadowCard: 'none',
    shadowButton: '2px 2px 0px #1a1918',
    shadowPressed: '0px 0px 0px #1a1918',
  },
  type: {
    fontBody: "'Times New Roman', 'Georgia', serif",
    fontDisplay: "'Times New Roman', 'Georgia', serif",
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
    easeBounce: 'linear',
    easeSoft: 'ease-out',
    durFast: '100ms',
    durMed: '200ms',
    durSlow: '400ms',
    entranceStyle: 'ink-fade',
  },
}

export const newspaperTheme: Theme = {
  id: 'newspaper',
  name: 'Newspaper',
  isDark: false,
  tokens: newspaperTokens,
  iconSet: {
    home: 'Newspaper',
    dashboard: 'FileSpreadsheet',
    insights: 'TrendingUp',
    archive: 'Archive',
    profile: 'PenTool',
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
    coverGradients: ['#ebe2d0', '#dfd3be'],
    coverInk: '#1a1918',
    coverSubInk: '#5c5750',
    spineColor: '#2b2926',
    coverPatternCss:
      'linear-gradient(to right, rgba(43, 41, 38, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(43, 41, 38, 0.04) 1px, transparent 1px)',
    coverPatternSize: '24px 24px',
    shapes: ['rule', 'column'],
    pattern: 'stripes',
    pageBg: '#faf7f0',
    pagePatternCss:
      'linear-gradient(to bottom, rgba(43, 41, 38, 0.045) 1px, transparent 1px)',
    pagePatternSize: '100% 24px',
    borderStyle: '2px double #2b2926',
    accentBorder: '#8b1e0f',
    texture: 'newsprint',
    fontTitle: newspaperTokens.type.fontDisplay,
    fontBody: newspaperTokens.type.fontBody,
  },
}
