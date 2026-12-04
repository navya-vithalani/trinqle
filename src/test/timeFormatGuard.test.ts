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

describe('Time Format Preference Guard (F2)', () => {
  it('prevents unguarded hardcoded AM/PM literals or direct formatTime12h calls in src/ui/**', () => {
    const rootDir = path.resolve(__dirname, '../..')
    const uiDir = path.join(rootDir, 'src', 'ui')
    const files = collectUiFiles(uiDir)
    const violations: string[] = []

    for (const file of files) {
      const normalized = file.replace(/\\/g, '/')
      const content = fs.readFileSync(file, 'utf-8')
      const lines = content.split('\n')

      lines.forEach((line, idx) => {
        if (/\bformatTime12h\b/.test(line)) {
          violations.push(`${path.relative(rootDir, file)}:${idx + 1} (direct formatTime12h)`)
        }
        // Check JSX text or string literals containing AM/PM except explicit 12h/24h ternaries or comments
        if (/(?:\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b|['"`](?:Prev\s+)?(?:AM|PM|Next\s+AM)['"`])/.test(line)) {
          const isGuardedByTimeFormat =
            line.includes('timeFormat') ||
            line.trim().startsWith('//') ||
            line.trim().startsWith('*')
          if (!isGuardedByTimeFormat) {
            violations.push(`${path.relative(rootDir, file)}:${idx + 1}: ${line.trim()}`)
          }
        }
      })

      // Ensure key time display files wire timeFormat or formatTimeByPreference
      if (normalized.endsWith('/src/ui/charts/PolarClockVisual.tsx')) {
        expect(content).toContain('getHourMarks')
        expect(content).toContain("timeFormat === '24h'")
      }
    }

    expect(violations).toEqual([])
  })
})
