import type { Theme, ThemeTokens } from './types'
import { createThemeIconSet, DEFAULT_THEME_SPACE, DEFAULT_THEME_TYPE_SCALE } from './defaults'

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
    ...DEFAULT_THEME_TYPE_SCALE,
    fontBody: "'Georgia', 'Times New Roman', serif",
    fontDisplay: "'Playfair Display', 'Georgia', serif",
    weightMedium: '500',
  },
  space: DEFAULT_THEME_SPACE,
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
  iconSet: createThemeIconSet({
    home: 'Crown',
    dashboard: 'Gem',
    profile: 'Shield',
  }),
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
