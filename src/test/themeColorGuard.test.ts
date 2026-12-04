import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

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

describe('Theme Color Consistency Guard (F1)', () => {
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
})
