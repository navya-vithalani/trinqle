import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { getAllThemes } from '../themes/registry'

function relativeLuminance(hex: string): number {
  const clean = hex.trim().replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255
  const norm = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * norm(r) + 0.7152 * norm(g) + 0.0722 * norm(b)
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const bright = Math.max(la, lb)
  const dark = Math.min(la, lb)
  return (bright + 0.05) / (dark + 0.05)
}

function collectUiFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectUiFiles(full, out)
    } else if (/\.(ts|tsx)$/i.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

describe('Theme Color Consistency Guard', () => {
  it('bans hardcoded Tailwind palette utility classes, raw bg-white/text-white, and inline hex colors across src/ui/**', () => {
    const rootDir = path.resolve(__dirname, '../..')
    const uiDir = path.join(rootDir, 'src', 'ui')
    const files = collectUiFiles(uiDir)
    const violations: string[] = []

    const rawColorRegex =
      /\b(?:bg|text|border)-(?:red|rose|amber|indigo|emerald|teal|blue|slate|zinc|neutral|green|yellow|purple|pink)-[0-9]+|\b(?:bg|text)-white\b|\btext-black\b|#[0-9a-fA-F]{6}\b/

    for (const file of files) {
      const normalized = file.replace(/\\/g, '/')
      // Data-viz palette intentionally defines fixed 10-series chart colors.
      if (normalized.endsWith('/src/ui/charts/palette.ts')) continue

      const content = fs.readFileSync(file, 'utf-8')
      const lines = content.split('\n')
      lines.forEach((line, idx) => {
        if (rawColorRegex.test(line)) {
          violations.push(`${path.relative(rootDir, file)}:${idx + 1}: ${line.trim()}`)
        }
      })
    }

    expect(violations).toEqual([])
  })

  it('guarantees WCAG AA (>= 4.5:1) contrast for ink, semantic status colors, and on-* button tokens across all 13 themes', () => {
    const failures: string[] = []
    for (const theme of getAllThemes()) {
      const c = theme.tokens.color
      const pairs: Array<[string, string, string]> = [
        ['ink on bg', c.ink, c.bg],
        ['ink on surface', c.ink, c.surface],
        ['inkSoft on bg', c.inkSoft, c.bg],
        ['inkSoft on surface', c.inkSoft, c.surface],
        ['onAccent on accent', c.onAccent, c.accent],
        ['onSuccess on success', c.onSuccess, c.success],
        ['onWarn on warn', c.onWarn, c.warn],
        ['onDanger on danger', c.onDanger, c.danger],
        ['accent on surface', c.accent, c.surface],
        ['success on surface', c.success, c.surface],
        ['warn on surface', c.warn, c.surface],
        ['danger on surface', c.danger, c.surface],
      ]
      for (const [label, fg, bg] of pairs) {
        const ratio = contrastRatio(fg, bg)
        if (ratio < 4.5) {
          failures.push(`${theme.id} ${label} (${fg} on ${bg}) = ${ratio.toFixed(2)}:1`)
        }
      }
    }
    expect(failures).toEqual([])
  })
})
