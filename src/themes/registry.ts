import { cutesyLightTheme, cutesyDarkTheme } from './cutesy'
import { clayLightTheme, clayDarkTheme } from './clay'
import { retroTheme } from './retro'
import { royalTheme } from './royal'
import { newspaperTheme } from './newspaper'
import { cyberpunkTheme } from './cyberpunk'
import type { Theme, ThemeTokens } from './types'

export const DEFAULT_THEME_ID = 'cutesy-light'

export const themeRegistry: Record<string, Theme> = {
  'cutesy-light': cutesyLightTheme,
  'cutesy-dark': cutesyDarkTheme,
  'clay-light': clayLightTheme,
  'clay-dark': clayDarkTheme,
  retro: retroTheme,
  royal: royalTheme,
  newspaper: newspaperTheme,
  cyberpunk: cyberpunkTheme,
}

/**
 * Legacy v1 theme ID aliases so existing chapters and backups resolve cleanly.
 */
export const THEME_ALIASES: Record<string, string> = {
  cutesy: 'cutesy-light',
  clay: 'clay-light',
  sports: 'cutesy-light',
}

/**
 * Resolves any stored or legacy theme ID (plus optional legacy isDark flag)
 * to a canonical v2 theme ID, falling back to `DEFAULT_THEME_ID`.
 */
export function resolveThemeId(themeId?: string | null, legacyIsDark = false): string {
  const raw = typeof themeId === 'string' ? themeId.trim() : ''
  if (!raw) return DEFAULT_THEME_ID

  if (legacyIsDark) {
    if (raw === 'cutesy' || raw === 'cutesy-light') return 'cutesy-dark'
    if (raw === 'clay' || raw === 'clay-light') return 'clay-dark'
  }

  const aliased = THEME_ALIASES[raw] ?? raw
  return themeRegistry[aliased] ? aliased : DEFAULT_THEME_ID
}

export function getTheme(themeId: string = DEFAULT_THEME_ID): Theme {
  return themeRegistry[resolveThemeId(themeId)] || cutesyLightTheme
}

export function getAllThemes(): Theme[] {
  return Object.values(themeRegistry)
}

export function applyThemeTokens(tokens: ThemeTokens, isDark: boolean = false): void {
  const root = document.documentElement

  // Colors
  root.style.setProperty('--color-bg', tokens.color.bg)
  root.style.setProperty('--color-surface', tokens.color.surface)
  root.style.setProperty('--color-ink', tokens.color.ink)
  root.style.setProperty('--color-ink-soft', tokens.color.inkSoft)
  root.style.setProperty('--color-line', tokens.color.line)
  root.style.setProperty('--color-accent', tokens.color.accent)
  root.style.setProperty('--color-accent2', tokens.color.accent2)
  root.style.setProperty('--color-accent3', tokens.color.accent3)
  root.style.setProperty('--color-accent4', tokens.color.accent4)
  root.style.setProperty('--color-success', tokens.color.success)
  root.style.setProperty('--color-warn', tokens.color.warn)
  root.style.setProperty('--color-danger', tokens.color.danger)
  root.style.setProperty('--color-star', tokens.color.star)
  root.style.setProperty('--color-chart1', tokens.color.chart1)
  root.style.setProperty('--color-chart2', tokens.color.chart2)
  root.style.setProperty('--color-chart3', tokens.color.chart3)
  root.style.setProperty('--color-chart4', tokens.color.chart4)
  root.style.setProperty('--color-chart5', tokens.color.chart5)
  root.style.setProperty('--color-chart6', tokens.color.chart6)
  root.style.setProperty('--color-chart7', tokens.color.chart7)
  root.style.setProperty('--color-chart8', tokens.color.chart8)

  // Shape
  root.style.setProperty('--radius-s', tokens.shape.radiusS)
  root.style.setProperty('--radius-m', tokens.shape.radiusM)
  root.style.setProperty('--radius-l', tokens.shape.radiusL)
  root.style.setProperty('--radius-pill', tokens.shape.radiusPill)
  root.style.setProperty('--border-w', tokens.shape.borderW)

  // Depth
  root.style.setProperty('--shadow-card', tokens.depth.shadowCard)
  root.style.setProperty('--shadow-button', tokens.depth.shadowButton)
  root.style.setProperty('--shadow-pressed', tokens.depth.shadowPressed)

  // Typography
  root.style.setProperty('--font-body', tokens.type.fontBody)
  root.style.setProperty('--font-display', tokens.type.fontDisplay)

  // Motion
  root.style.setProperty('--ease-bounce', tokens.motion.easeBounce)
  root.style.setProperty('--ease-soft', tokens.motion.easeSoft)
  root.style.setProperty('--dur-fast', tokens.motion.durFast)
  root.style.setProperty('--dur-med', tokens.motion.durMed)
  root.style.setProperty('--dur-slow', tokens.motion.durSlow)

  // Update theme-color meta tag
  const metaTheme = document.querySelector('meta[name="theme-color"]')
  if (metaTheme) {
    metaTheme.setAttribute('content', tokens.color.bg)
  }

  if (isDark) {
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
  }
}

export function applyThemeById(themeId: string = DEFAULT_THEME_ID): void {
  const theme = getTheme(themeId)
  applyThemeTokens(theme.tokens, theme.isDark)

  const root = document.documentElement
  root.setAttribute('data-theme', theme.id)

  // Theme-specific tab variations
  if (theme.id === 'clay-light' || theme.id === 'clay-dark') {
    root.style.setProperty('--tab-home-lift', '-6px')
    root.style.setProperty('--tab-home-radius', '18px')
    root.style.setProperty(
      '--tab-home-shadow',
      'inset 0 2px 4px rgba(255, 255, 255, 0.5), 0 4px 12px rgba(90, 50, 30, 0.2)'
    )
    root.style.setProperty('--tab-home-bg', 'transparent')
    root.style.setProperty('--tab-home-active-bg', 'var(--color-bg)')
  } else if (theme.id === 'cyberpunk') {
    root.style.setProperty('--tab-home-lift', '-4px')
    root.style.setProperty('--tab-home-radius', '4px')
    root.style.setProperty(
      '--tab-home-shadow',
      '0 0 12px rgba(0, 240, 255, 0.6), inset 0 0 4px #00f0ff'
    )
    root.style.setProperty('--tab-home-bg', 'transparent')
    root.style.setProperty('--tab-home-active-bg', 'var(--color-bg)')
  } else if (theme.id === 'royal') {
    // Big Shiny Home Button for Royal Theme
    root.style.setProperty('--tab-home-lift', '-14px')
    root.style.setProperty('--tab-home-radius', '9999px')
    root.style.setProperty(
      '--tab-home-shadow',
      '0 0 24px rgba(255, 215, 0, 0.8), 0 6px 18px rgba(184, 134, 11, 0.5), inset 0 2px 4px rgba(255, 255, 255, 0.9)'
    )
    root.style.setProperty(
      '--tab-home-bg',
      'linear-gradient(135deg, #ffd700 0%, #daa520 50%, #fff3a8 100%)'
    )
    root.style.setProperty(
      '--tab-home-active-bg',
      'linear-gradient(135deg, #fff2a3 0%, #ffd700 50%, #b8860b 100%)'
    )
    root.style.setProperty('--tab-home-active-color', '#29153b')
    root.style.setProperty('--tab-home-inactive-color', '#4a154b')
  } else if (theme.id === 'retro') {
    // Tactile beveled button
    root.style.setProperty('--tab-home-lift', '-4px')
    root.style.setProperty('--tab-home-radius', '4px')
    root.style.setProperty(
      '--tab-home-shadow',
      'inset 1.5px 1.5px 0px #ffffff, inset -1.5px -1.5px 0px #505050, 2px 2px 0px #000000'
    )
    root.style.setProperty('--tab-home-bg', 'transparent')
    root.style.setProperty('--tab-home-active-bg', 'var(--color-bg)')
  } else if (theme.id === 'newspaper') {
    // Broadsheet square framing
    root.style.setProperty('--tab-home-lift', '0px')
    root.style.setProperty('--tab-home-radius', '0px')
    root.style.setProperty('--tab-home-shadow', 'none')
    root.style.setProperty('--tab-home-bg', 'transparent')
    root.style.setProperty('--tab-home-active-bg', 'var(--color-bg)')
  } else {
    root.style.setProperty('--tab-home-lift', '0px')
    root.style.setProperty('--tab-home-radius', '9999px')
    root.style.setProperty('--tab-home-shadow', 'none')
    root.style.setProperty('--tab-home-bg', 'transparent')
    root.style.setProperty('--tab-home-active-bg', 'var(--color-bg)')
  }
}

/**
 * Generates a monochrome Archive token set generically from any theme's tokens.
 * Removed in Feature 19.
 */
function buildGenericArchiveTokens(theme: Theme): ThemeTokens {
  const base = theme.tokens
  if (theme.isDark) {
    return {
      ...base,
      color: {
        bg: '#0e1014',
        surface: '#181b22',
        ink: '#e2e5eb',
        inkSoft: '#88919e',
        line: '#282d38',
        accent: '#8a95a3',
        accent2: '#68727d',
        accent3: '#525b65',
        accent4: '#3f454d',
        success: '#6c7a72',
        warn: '#85806d',
        danger: '#856d6d',
        star: '#8a95a3',
        chart1: '#a0a8b3',
        chart2: '#7a828c',
        chart3: '#5e656e',
        chart4: '#8a95a3',
        chart5: '#68727d',
        chart6: '#525b65',
        chart7: '#9098a3',
        chart8: '#454c54',
      },
      depth: {
        shadowCard: '0 0 0 1px #282d38',
        shadowButton: '0 2px 0 #282d38',
        shadowPressed: '0 0 0 #282d38',
      },
    }
  }
  return {
    ...base,
    color: {
      bg: '#f5f4f2',
      surface: '#ffffff',
      ink: '#2d2b30',
      inkSoft: '#75707a',
      line: '#e0ddd8',
      accent: '#595561',
      accent2: '#757080',
      accent3: '#918b9e',
      accent4: '#adabb5',
      success: '#556159',
      warn: '#665f52',
      danger: '#665252',
      star: '#757080',
      chart1: '#3a3840',
      chart2: '#595561',
      chart3: '#757080',
      chart4: '#918b9e',
      chart5: '#4a4752',
      chart6: '#67626e',
      chart7: '#837d8c',
      chart8: '#a19ca8',
    },
    depth: {
      shadowCard: '0 4px 0 #e0ddd8',
      shadowButton: '0 3px 0 #45403a',
      shadowPressed: '0 1px 0 #45403a',
    },
  }
}

/**
 * Applies the monochrome archive variant for the chosen chapter theme.
 * Keeps the theme's icons, shapes, depth, and motion, but desaturates colors.
 */
export function applyArchiveTheme(themeId: string): void {
  const theme = getTheme(themeId)
  applyThemeTokens(buildGenericArchiveTokens(theme), theme.isDark)

  const root = document.documentElement
  root.setAttribute('data-theme', theme.id)
  root.setAttribute('data-archive', 'true')
}

/**
 * Restores live mode theme tokens and clears archive attribute.
 */
export function restoreLiveTheme(themeId: string = DEFAULT_THEME_ID): void {
  const root = document.documentElement
  root.removeAttribute('data-archive')
  applyThemeById(themeId)
}
