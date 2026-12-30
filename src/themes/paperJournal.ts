import type { Theme, ThemeTokens } from './types'
import { createThemeIconSet, DEFAULT_THEME_SPACE, DEFAULT_THEME_TYPE_SCALE } from './defaults'

const PAPER_GRAIN_SVG_DATA_URI =
  "url(data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='180'%20height='180'%20viewBox='0%200%20180%20180'%3E%3Cfilter%20id='n'%3E%3CfeTurbulence%20type='fractalNoise'%20baseFrequency='0.82'%20numOctaves='3'%20stitchTiles='stitch'/%3E%3CfeColorMatrix%20type='matrix'%20values='0%200%200%200%200.42%200%200%200%200%200.31%200%200%200%200%200.18%200%200%200%200.08%200'/%3E%3C/filter%3E%3Crect%20width='180'%20height='180'%20filter='url(%23n)'/%3E%3C/svg%3E)"

const paperJournalTokens: ThemeTokens = {
  color: {
    bg: '#faf5eb',
    surface: '#fffdf8',
    ink: '#26211c',
    inkSoft: '#574f45',
    muted: '#6c6257',
    onAccent: '#ffffff',
    onInk: '#faf5eb',
    onSuccess: '#ffffff',
    onWarn: '#ffffff',
    onDanger: '#ffffff',
    line: '#ddd3c0',
    accent: '#9a3412',
    accent2: '#2f5d50',
    accent3: '#b45309',
    accent4: '#5b4b73',
    success: '#2f6b47',
    warn: '#b45309',
    danger: '#b91c1c',
    star: '#c98212',
    chart1: '#9a3412',
    chart2: '#2f5d50',
    chart3: '#1e4d7b',
    chart4: '#b45309',
    chart5: '#6b3f69',
    chart6: '#4d6b2f',
    chart7: '#8c4a27',
    chart8: '#4a5568',
  },
  shape: {
    radiusS: '6px',
    radiusM: '10px',
    radiusL: '14px',
    radiusPill: '9999px',
    borderW: '1.5px',
    buttonShape: 'pill',
  },
  depth: {
    shadowCard:
      '0 2px 6px rgba(62, 48, 30, 0.07), 0 1px 0 rgba(62, 48, 30, 0.06), 3px 3px 0 rgba(221, 211, 192, 0.55)',
    shadowButton: '0 2px 5px rgba(62, 48, 30, 0.08)',
    shadowPressed: 'inset 0 1px 3px rgba(62, 48, 30, 0.14)',
  },
  type: {
    ...DEFAULT_THEME_TYPE_SCALE,
    fontBody: "'Kalam', cursive, sans-serif",
    fontSubtitle: "'Caveat', cursive, serif",
    fontDisplay: "'Dancing Script', cursive, serif",
    sizeS: '0.94rem',
    sizeM: '1.08rem',
    sizeL: '1.26rem',
    sizeXL: '1.55rem',
    weightNormal: '500',
  },
  space: DEFAULT_THEME_SPACE,
  motion: {
    easeBounce: 'cubic-bezier(0.25, 0.85, 0.45, 1)',
    easeSoft: 'cubic-bezier(0.4, 0, 0.2, 1)',
    durFast: '180ms',
    durMed: '300ms',
    durSlow: '460ms',
    entranceStyle: 'float',
  },
}

export const paperJournalTheme: Theme = {
  id: 'paper-journal',
  name: 'Paper Journal',
  isDark: false,
  tokens: paperJournalTokens,
  iconSet: createThemeIconSet({
    home: 'PenTool',
    dashboard: 'FileSpreadsheet',
  }),
  book: {
    coverGradients: ['#6b3f28', '#4d2c1b'],
    coverInk: '#faf5eb',
    coverSubInk: 'rgba(250, 245, 235, 0.82)',
    spineColor: '#361d10',
    coverPatternCss:
      'repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.04) 0px, rgba(255, 255, 255, 0.04) 2px, transparent 2px, transparent 10px)',
    coverPatternSize: '14px 14px',
    shapes: ['ribbon', 'deckled'],
    pattern: 'stripes',
    pageBg: '#fffdf8',
    pagePatternCss: `${PAPER_GRAIN_SVG_DATA_URI}, repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(154, 52, 18, 0.08) 28px)`,
    pagePatternSize: '180px 180px, 100% 28px',
    borderStyle: '1.5px solid #ddd3c0',
    accentBorder: '#9a3412',
    texture: 'cotton-grain',
    fontTitle: paperJournalTokens.type.fontDisplay,
    fontSubtitle: paperJournalTokens.type.fontSubtitle,
    fontBody: paperJournalTokens.type.fontBody,
  },
}
