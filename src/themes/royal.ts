import type { Theme, ThemeTokens } from './types'

const royalTokens: ThemeTokens = {
  color: {
    bg: '#faf6ee', // royal ivory parchment
    surface: '#ffffff',
    ink: '#29153b', // deep imperial amethyst (> 11:1)
    inkSoft: '#684e7a', // readable soft violet (> 5:1)
    muted: '#684e7a',
    onAccent: '#ffffff',
    onInk: '#faf6ee',
    onSuccess: '#ffffff',
    onWarn: '#ffffff',
    onDanger: '#ffffff',
    line: '#eadfcb', // gold leaf border tone
    accent: '#8a6200', // burnished antique gold (>= 4.5:1 on white)
    accent2: '#5b1b5e', // royal velvet purple
    accent3: '#8b0000', // imperial ruby red
    accent4: '#0e3d59', // sapphire navy
    success: '#1b6338',
    warn: '#b45309',
    danger: '#8b0000',
    star: '#d4af37', // 24k gold
    chart1: '#b8860b',
    chart2: '#5b1b5e',
    chart3: '#8b0000',
    chart4: '#0e3d59',
    chart5: '#806d20',
    chart6: '#2e5e43',
    chart7: '#753b82',
    chart8: '#4b6584',
  },
  shape: {
    radiusS: '6px',
    radiusM: '12px',
    radiusL: '20px',
    radiusPill: '9999px',
    borderW: '2px',
    buttonShape: 'pill',
  },
  depth: {
    shadowCard: '0 8px 24px rgba(184, 134, 11, 0.12), 0 2px 6px rgba(41, 21, 59, 0.05)',
    shadowButton: '0 4px 14px rgba(184, 134, 11, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
    shadowPressed: '0 1px 4px rgba(184, 134, 11, 0.5)',
  },
  type: {
    fontBody: "'Georgia', 'Times New Roman', serif",
    fontDisplay: "'Playfair Display', 'Georgia', serif",
    sizeS: '0.8125rem',
    sizeM: '0.9375rem',
    sizeL: '1.125rem',
    sizeXL: '1.375rem',
    weightNormal: '400',
    weightMedium: '500',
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
    easeBounce: 'cubic-bezier(0.2, 1.2, 0.4, 1)',
    easeSoft: 'cubic-bezier(0.16, 1, 0.3, 1)',
    durFast: '160ms',
    durMed: '320ms',
    durSlow: '640ms',
    entranceStyle: 'regal-fade',
  },
}

export const royalTheme: Theme = {
  id: 'royal',
  name: 'Royal',
  isDark: false,
  tokens: royalTokens,
  iconSet: {
    home: 'Crown',
    dashboard: 'Gem',
    insights: 'Sparkles',
    archive: 'BookOpen',
    profile: 'Shield',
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
    coverGradients: ['#29153b', '#5b1b5e'],
    coverInk: '#faf6ee',
    coverSubInk: 'rgba(250, 246, 238, 0.85)',
    spineColor: '#190b26',
    coverPatternCss:
      'repeating-linear-gradient(45deg, rgba(212, 175, 55, 0.12) 0 1px, transparent 1px 18px), repeating-linear-gradient(-45deg, rgba(212, 175, 55, 0.12) 0 1px, transparent 1px 18px)',
    coverPatternSize: '26px 26px',
    shapes: ['crest', 'filigree'],
    pattern: 'plain',
    pageBg: '#fbf8f1',
    pagePatternCss:
      'radial-gradient(rgba(184, 134, 11, 0.08) 1px, transparent 1px)',
    pagePatternSize: '26px 26px',
    borderStyle: '2px solid #b8860b',
    accentBorder: '#b8860b',
    texture: 'vellum',
    fontTitle: royalTokens.type.fontDisplay,
    fontBody: royalTokens.type.fontBody,
  },
}
