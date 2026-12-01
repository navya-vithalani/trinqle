import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

function collectUiFiles(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) collectUiFiles(fullPath, files)
    else if (/\.(ts|tsx|js|jsx)$/i.test(entry.name)) files.push(fullPath)
  }
  return files
}

describe('Shared user date formatting', () => {
  it('prevents UI-local date formatting APIs and hand-built date strings', () => {
    const root = path.resolve(__dirname, '../..')
    const files = collectUiFiles(path.join(root, 'src', 'ui'))
    const forbiddenPatterns = [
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
      for (const pattern of forbiddenPatterns) {
        if (pattern.test(source)) {
          violations.push(`${path.relative(root, file)}: ${pattern}`)
        }
      }
    }

    expect(violations).toEqual([])
  })
})
