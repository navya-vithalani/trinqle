import type { Theme, ThemeTokens } from './types'

const cyberpunkTokens: ThemeTokens = {
  color: {
    bg: '#07080d', // Deep obsidian void
    surface: '#10131e', // Cyber carbon plate
    ink: '#f0f6fc', // Crisp glitch ice white (contrast > 15:1)
    inkSoft: '#8b9bb4', // Readable cold steel (contrast > 6:1)
    muted: '#8b9bb4',
    onAccent: '#07080d',
    onInk: '#07080d',
    onSuccess: '#07080d',
    onWarn: '#07080d',
    onDanger: '#07080d',
    line: '#1e2638', // Neon circuit grid
    accent: '#00f0ff', // Electric cyan
    accent2: '#ff0055', // Hot neon magenta
    accent3: '#ffe600', // Electric hazard yellow
    accent4: '#a855f7', // Cyber violet
    success: '#00ff9d', // Matrix green
    warn: '#ffaa00', // Cyber amber
    danger: '#ff476c', // High-contrast neon red alert
    star: '#ffe600',
    chart1: '#00f0ff',
    chart2: '#ff0055',
    chart3: '#ffe600',
    chart4: '#a855f7',
    chart5: '#00ff9d',
    chart6: '#ffaa00',
    chart7: '#00c3ff',
    chart8: '#d600ff',
  },
  shape: {
    radiusS: '2px',
    radiusM: '4px',
    radiusL: '8px',
    radiusPill: '4px',
    borderW: '2px',
    buttonShape: 'sharp',
  },
  depth: {
    shadowCard: '0 0 16px rgba(0, 240, 255, 0.12), inset 0 0 1px #00f0ff',
    shadowButton: '0 0 14px rgba(0, 240, 255, 0.4), 0 3px 0 #008899',
    shadowPressed: '0 0 6px rgba(0, 240, 255, 0.6), inset 0 2px 4px rgba(0, 0, 0, 0.5)',
  },
  type: {
    fontBody: "'Rajdhani', 'Space Grotesk', system-ui, sans-serif",
    fontDisplay: "'Orbitron', 'Rajdhani', system-ui, sans-serif",
    sizeS: '0.8125rem',
    sizeM: '0.9375rem',
    sizeL: '1.125rem',
    sizeXL: '1.375rem',
    weightNormal: '500',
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
    easeBounce: 'cubic-bezier(0.1, 1.2, 0.2, 1)',
    easeSoft: 'cubic-bezier(0.16, 1, 0.3, 1)',
    durFast: '120ms',
    durMed: '250ms',
    durSlow: '500ms',
    entranceStyle: 'cyber-snap',
  },
}

export const cyberpunkTheme: Theme = {
  id: 'cyberpunk',
  name: 'Cyberpunk',
  isDark: true,
  tokens: cyberpunkTokens,
  iconSet: {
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
  },
  book: {
    coverGradients: ['#07080d', '#162447'],
    coverInk: '#00f0ff',
    coverSubInk: 'rgba(240, 246, 252, 0.8)',
    spineColor: '#04050a',
    coverPatternCss:
      'linear-gradient(to right, rgba(0, 240, 255, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 0, 85, 0.1) 1px, transparent 1px)',
    coverPatternSize: '20px 20px',
    shapes: ['circuit', 'chevron'],
    pattern: 'grid',
    pageBg: '#0d101b',
    pagePatternCss:
      'linear-gradient(to right, rgba(0, 240, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(0, 240, 255, 0.045) 1px, transparent 1px)',
    pagePatternSize: '24px 24px',
    borderStyle: '1.5px solid #00f0ff',
    accentBorder: '#00f0ff',
    texture: 'scanline-grid',
    fontTitle: cyberpunkTokens.type.fontDisplay,
    fontBody: cyberpunkTokens.type.fontBody,
  },
}
