import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { getAllThemes } from '../themes/registry'

const EMOJI_REGEX = /\p{Extended_Pictographic}/u

function collectFiles(dir: string, extRegex: RegExp, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === 'dist' ||
      entry.name === '.vercel'
    ) {
      continue
    }
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectFiles(full, extRegex, out)
    } else if (entry.isFile() && extRegex.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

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
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

describe('Static Policy & Accessibility Guards', () => {
  const rootDir = path.resolve(__dirname, '../..')
  const uiDir = path.join(rootDir, 'src', 'ui')

  it('bans UTC toISOString().slice(0, 10) date slicing in src/', () => {
    const files = collectFiles(path.join(rootDir, 'src'), /\.(ts|tsx|js|jsx|cjs|mjs)$/i)
    const pattern = /\.toISOString\(\)\.slice\(\s*0\s*,\s*10\s*\)/
    const violations: string[] = []
    for (const file of files) {
      if (file.endsWith('staticPolicyGuards.test.ts')) continue
      fs.readFileSync(file, 'utf-8').split('\n').forEach((line, idx) => {
        if (pattern.test(line)) violations.push(`${path.relative(rootDir, file)}:${idx + 1}`)
      })
    }
    expect(violations).toEqual([])
  })

  it('prevents UI-local date formatting APIs and hand-built date strings', () => {
    const files = collectFiles(uiDir, /\.(ts|tsx|js|jsx)$/i)
    const forbidden = [
      /\btoLocaleDateString\s*\(/,
      /\btoLocaleString\s*\(/,
      /\btoLocaleTimeString\s*\(/,
      /\bIntl\.DateTimeFormat\s*\(/,
      /\.toISOString\(\)\.slice\(\s*0\s*,\s*10\s*\)/,
      /(?:date|Date)\w*\.slice\(\s*5\s*\)/,
      /\$\{[^}]*getFullYear\(\)[^}]*\}/,
    ]
    const violations: string[] = []
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8')
      for (const pattern of forbidden) {
        if (pattern.test(source)) violations.push(`${path.relative(rootDir, file)}: ${pattern}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('prevents unguarded hardcoded AM/PM literals or direct formatTime12h calls in src/ui/**', () => {
    const files = collectFiles(uiDir, /\.(ts|tsx)$/i)
    const violations: string[] = []
    for (const file of files) {
      const normalized = file.replace(/\\/g, '/')
      const content = fs.readFileSync(file, 'utf-8')
      content.split('\n').forEach((line, idx) => {
        if (/\bformatTime12h\b/.test(line)) {
          violations.push(`${path.relative(rootDir, file)}:${idx + 1} (direct formatTime12h)`)
        }
        if (/(?:\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b|['"`](?:Prev\s+)?(?:AM|PM|Next\s+AM)['"`])/.test(line)) {
          const guarded = line.includes('timeFormat') || line.trim().startsWith('//') || line.trim().startsWith('*')
          if (!guarded) violations.push(`${path.relative(rootDir, file)}:${idx + 1}: ${line.trim()}`)
        }
      })
      if (normalized.endsWith('/src/ui/charts/PolarClockVisual.tsx')) {
        expect(content).toContain('getHourMarks')
        expect(content).toContain("timeFormat === '24h'")
      }
    }
    expect(violations).toEqual([])
  })

  it('bans hardcoded Tailwind palette classes, raw white/black, and inline hex colors across src/ui/**', () => {
    const files = collectFiles(uiDir, /\.(ts|tsx)$/i)
    const rawColorRegex =
      /\b(?:bg|text|border)-(?:red|rose|amber|indigo|emerald|teal|blue|slate|zinc|neutral|green|yellow|purple|pink)-[0-9]+|\b(?:bg|text)-white\b|\btext-black\b|#[0-9a-fA-F]{6}\b/
    const violations: string[] = []
    for (const file of files) {
      if (file.replace(/\\/g, '/').endsWith('/src/ui/charts/palette.ts')) continue
      fs.readFileSync(file, 'utf-8').split('\n').forEach((line, idx) => {
        if (rawColorRegex.test(line)) violations.push(`${path.relative(rootDir, file)}:${idx + 1}: ${line.trim()}`)
      })
    }
    expect(violations).toEqual([])
  })

  it('guarantees WCAG AA (>= 4.5:1) contrast across all themes', () => {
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
        if (ratio < 4.5) failures.push(`${theme.id} ${label} (${fg} on ${bg}) = ${ratio.toFixed(2)}:1`)
      }
    }
    expect(failures).toEqual([])
  })

  it('strictly forbids emoji characters in src/, docs/, and public/', () => {
    const dirs = ['src', 'docs', 'public'].map((d) => path.join(rootDir, d))
    const files = dirs.flatMap((d) => collectFiles(d, /\.(ts|tsx|js|jsx|json|md|html|css|csv)$/i))
    const violations: string[] = []
    for (const file of files) {
      if (file.endsWith('staticPolicyGuards.test.ts')) continue
      fs.readFileSync(file, 'utf-8').split('\n').forEach((lineText, idx) => {
        const match = lineText.match(EMOJI_REGEX)
        if (match) violations.push(`${path.relative(rootDir, file)}:${idx + 1} (${match[0]})`)
      })
    }
    expect(violations).toEqual([])
  })
})
