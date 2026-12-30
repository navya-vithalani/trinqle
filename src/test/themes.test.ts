import { describe, it, expect } from 'vitest'
import { clayLightTheme, clayDarkTheme } from '../themes/clay'
import { cutesyLightTheme, cutesyDarkTheme } from '../themes/cutesy'
import { cyberpunkTheme } from '../themes/cyberpunk'
import { minimalProTheme } from '../themes/minimalPro'
import { comicTheme } from '../themes/comic'
import { pixelTheme } from '../themes/pixel'
import { paperJournalTheme } from '../themes/paperJournal'
import { midnightTheme } from '../themes/midnight'
import { getThemeEmbeddedFontFamilies } from '../core/exportFonts'
import {
  DEFAULT_THEME_ID,
  getTheme,
  getAllThemes,
  resolveThemeId,
  themeRegistry,
} from '../themes/registry'

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function relativeLuminance(hex: string): number {
  const channels = hexToRgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1)
  const l2 = relativeLuminance(hex2)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

describe('Theme System', () => {
  it('registers exactly the 13 canonical single-look themes without sports', () => {
    const all = getAllThemes()
    const ids = all.map((t) => t.id)
    expect(ids).toEqual([
      'cutesy-light',
      'cutesy-dark',
      'clay-light',
      'clay-dark',
      'retro',
      'royal',
      'newspaper',
      'cyberpunk',
      'minimal-pro',
      'comic',
      'pixel',
      'paper-journal',
      'midnight',
    ])
    expect(themeRegistry['sports']).toBeUndefined()
    expect(cutesyLightTheme.isDark).toBe(false)
    expect(cutesyDarkTheme.isDark).toBe(true)
    expect(clayLightTheme.isDark).toBe(false)
    expect(clayDarkTheme.isDark).toBe(true)
    expect(cyberpunkTheme.isDark).toBe(true)
    expect(minimalProTheme.isDark).toBe(false)
    expect(comicTheme.isDark).toBe(false)
    expect(pixelTheme.isDark).toBe(false)
    expect(paperJournalTheme.isDark).toBe(false)
    expect(midnightTheme.isDark).toBe(true)
  })

  it('resolves legacy theme aliases and unknown IDs cleanly', () => {
    expect(resolveThemeId('cutesy')).toBe('cutesy-light')
    expect(resolveThemeId('clay')).toBe('clay-light')
    expect(resolveThemeId('sports')).toBe('cutesy-light')
    expect(resolveThemeId('cutesy', true)).toBe('cutesy-dark')
    expect(resolveThemeId('clay', true)).toBe('clay-dark')
    expect(resolveThemeId('unknown-theme')).toBe(DEFAULT_THEME_ID)
    expect(resolveThemeId('')).toBe(DEFAULT_THEME_ID)
    expect(getTheme('cutesy').id).toBe('cutesy-light')
    expect(getTheme('sports').id).toBe('cutesy-light')
  })

  it('ensures all 13 themes pass WCAG AA contrast checks for ink, inkSoft, onAccent, and onInk', () => {
    for (const theme of getAllThemes()) {
      const { bg, surface, ink, inkSoft, accent, onAccent, onInk, warn, danger } = theme.tokens.color
      expect(contrastRatio(ink, bg), `${theme.id} ink vs bg`).toBeGreaterThanOrEqual(7.0)
      expect(contrastRatio(ink, surface), `${theme.id} ink vs surface`).toBeGreaterThanOrEqual(7.0)
      expect(contrastRatio(inkSoft, bg), `${theme.id} inkSoft vs bg`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(inkSoft, surface), `${theme.id} inkSoft vs surface`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(onAccent, accent), `${theme.id} onAccent vs accent`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(onInk, ink), `${theme.id} onInk vs ink`).toBeGreaterThanOrEqual(7.0)
      expect(warn).not.toBe(danger)
    }
  })

  it('provides complete tokens, typography, and embedded export fonts for all 5 new themes', () => {
    expect(minimalProTheme.tokens.type.fontDisplay).toContain('Inter')
    expect(minimalProTheme.tokens.shape.borderW).toBe('1px')
    expect(getThemeEmbeddedFontFamilies(minimalProTheme)).toEqual(['Inter'])

    expect(comicTheme.tokens.type.fontDisplay).toContain('Bangers')
    expect(comicTheme.tokens.type.fontBody).toContain('Inter')
    expect(comicTheme.tokens.depth.shadowCard).toBe('4px 4px 0px #111111')
    expect(getThemeEmbeddedFontFamilies(comicTheme)).toEqual(['Inter', 'Bangers'])

    expect(pixelTheme.tokens.type.fontDisplay).toContain('Pixelify Sans')
    expect(pixelTheme.tokens.type.fontBody).toContain('Inter')
    expect(pixelTheme.tokens.shape.radiusL).toBe('0px')
    expect(getThemeEmbeddedFontFamilies(pixelTheme)).toEqual(['Inter', 'Pixelify Sans'])

    expect(paperJournalTheme.tokens.type.fontDisplay).toContain('Dancing Script')
    expect(paperJournalTheme.tokens.type.fontSubtitle).toContain('Caveat')
    expect(paperJournalTheme.tokens.type.fontBody).toContain('Kalam')
    expect(paperJournalTheme.book?.pagePatternCss).toContain('feTurbulence')
    expect(getThemeEmbeddedFontFamilies(paperJournalTheme)).toEqual([
      'Caveat',
      'Dancing Script',
      'Kalam',
    ])

    expect(midnightTheme.tokens.color.bg).toBe('#000000')
    expect(midnightTheme.tokens.color.surface).toBe('#0d0d10')
    expect(midnightTheme.tokens.depth.shadowCard).toBe('none')
    expect(getThemeEmbeddedFontFamilies(midnightTheme)).toEqual(['Inter'])
  })

  it('provides complete tokens for cyberpunk and clay twins with typography', () => {
    expect(cyberpunkTheme.tokens.color.bg).toBe('#07080d')
    expect(cyberpunkTheme.tokens.color.accent).toBe('#00f0ff')
    expect(cyberpunkTheme.tokens.type.fontDisplay).toContain('Orbitron')
    expect(cyberpunkTheme.tokens.type.fontBody).toContain('Rajdhani')
    expect(cyberpunkTheme.tokens.shape.radiusPill).toBe('4px')

    expect(clayLightTheme.tokens.type.fontDisplay).toContain('Comfortaa')
    expect(clayDarkTheme.tokens.type.fontDisplay).toContain('Comfortaa')
    expect(clayLightTheme.tokens.shape).toEqual(clayDarkTheme.tokens.shape)
    expect(cutesyLightTheme.tokens.shape).toEqual(cutesyDarkTheme.tokens.shape)
  })

  it('maps all required semantic icon keys without emojis', () => {
    const iconSet = clayLightTheme.iconSet
    expect(iconSet.home).toBe('Home')
    expect(iconSet.dashboard).toBe('LayoutDashboard')
    expect(iconSet.insights).toBe('Sparkles')
    expect(iconSet.archive).toBe('BookOpen')
    expect(iconSet.profile).toBe('User')
  })

  it('switches multi-view characters between side and front view during locomotion', async () => {
    const { initCharacterAnimator } = await import('../characters/animator')
    let currentView = 'front'
    const mockContainer = {
      querySelector: () => null,
      querySelectorAll: () => [],
    } as unknown as HTMLElement

    const unicornAnimator = initCharacterAnimator(mockContainer, {
      characterId: 'unicorn',
      onViewChange: (next) => {
        currentView = next
      },
    })
    unicornAnimator.playClip('gallop')
    expect(currentView).toBe('side')
    unicornAnimator.destroy()

    const rabbitAnimator = initCharacterAnimator(mockContainer, {
      characterId: 'rabbit',
      onViewChange: (next) => {
        currentView = next
      },
    })
    rabbitAnimator.playClip('hop')
    expect(currentView).toBe('side')
    rabbitAnimator.destroy()
  })
})
