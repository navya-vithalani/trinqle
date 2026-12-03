import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  ICON_GUIDE_AREAS,
  ICON_REGISTRY,
  getIconAriaLabel,
  getIconRegistryList,
  type IconRegistryId,
} from '../core/iconRegistry'

function walkTsxFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkTsxFiles(full))
    } else if (full.endsWith('.tsx')) {
      results.push(full)
    }
  }
  return results
}

function findOpenTagEnd(html: string): number {
  let depth = 0
  let quote: string | null = null
  for (let i = 0; i < html.length; i++) {
    const ch = html[i]
    if (quote) {
      if (ch === '\\') {
        i += 1
      } else if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '{') {
      depth += 1
      continue
    }
    if (ch === '}') {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (ch === '>' && depth === 0) {
      return i
    }
  }
  return -1
}

function isIconOnlyButtonBlock(buttonHtml: string): boolean {
  const openTagEnd = findOpenTagEnd(buttonHtml)
  if (openTagEnd === -1) return false
  const inner = buttonHtml.slice(openTagEnd + 1, buttonHtml.length - '</button>'.length)

  // Ignore card / list-row buttons that render readable text elements alongside icons
  if (/<(?:span|div|p|strong)\b(?![^>]*sr-only)[^>]*>[\s\S]*?<\/(?:span|div|p|strong)>/.test(inner)) {
    return false
  }

  // Must contain a JSX component tag (Lucide icon) or inline <svg>
  if (!/<[A-Z][A-Za-z0-9]*\b|<svg\b/.test(inner)) return false

  // Remove JSX tags to inspect remaining text / expressions
  const withoutTags = inner.replace(/<[^>]+>/g, ' ')
  // Check for string literals returned inside JSX expressions like {cond ? 'Yes' : 'No'}
  const exprStringMatches = [...withoutTags.matchAll(/\{[^}]*['"`]([A-Za-z0-9][^'"`]*)['"`][^}]*\}/g)]
  for (const m of exprStringMatches) {
    if (/[A-Za-z0-9]/.test(m[1])) return false
  }
  if (/\{[\s\S]*?\}/.test(withoutTags)) {
    const strippedExpr = withoutTags.replace(/\{[\s\S]*?\}/g, ' ').replace(/&\w+;/g, ' ').trim()
    if (/[A-Za-z0-9]/.test(strippedExpr)) return false
    const hasTagOnlyExpr = /\{[^}]*<[A-Z][A-Za-z0-9]*\b|\{[^}]*<svg\b/.test(inner)
    const hasTextExpr = /\{[a-zA-Z0-9_?.[\] ]+\}/.test(inner)
    if (hasTextExpr && !hasTagOnlyExpr) return false
  } else {
    const bareText = withoutTags.replace(/&\w+;/g, ' ').trim()
    if (/[A-Za-z0-9]/.test(bareText)) return false
  }

  return true
}

describe('Feature 22: Icon Registry & Icon Guide completeness', () => {
  it('defines non-empty label, meaning, where, details, and valid area for every registry icon', () => {
    const entries = getIconRegistryList()
    const validAreas = new Set(ICON_GUIDE_AREAS.map((a) => a.id))
    expect(entries.length).toBeGreaterThan(25)

    for (const entry of entries) {
      expect(validAreas.has(entry.area)).toBe(true)
      expect(entry.label.trim().length).toBeGreaterThan(0)
      expect(entry.meaning.trim().length).toBeGreaterThan(0)
      expect(entry.where.trim().length).toBeGreaterThan(0)
      expect(entry.details.trim().length).toBeGreaterThan(0)
      expect(getIconAriaLabel(entry.id as IconRegistryId)).toContain(entry.label)
    }
  })

  it('requires every icon-only <button> in src/ui to reference ICON_REGISTRY via data-icon-id', () => {
    const uiRoot = path.resolve(process.cwd(), 'src/ui')
    const files = walkTsxFiles(uiRoot)
    const missing: string[] = []
    const invalidIds: string[] = []
    const buttonRe = /<button\b[\s\S]*?<\/button>/g

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8')
      let match: RegExpExecArray | null
      while ((match = buttonRe.exec(content)) !== null) {
        const block = match[0]
        if (!isIconOnlyButtonBlock(block)) continue

        const line = content.slice(0, match.index).split('\n').length
        const rel = path.relative(process.cwd(), file).replace(/\\/g, '/')
        const idMatch = block.match(/data-icon-id=["']([a-z0-9_]+)["']/)
        if (!idMatch) {
          missing.push(`${rel}:${line}`)
        } else if (!(idMatch[1] in ICON_REGISTRY)) {
          invalidIds.push(`${rel}:${line} (${idMatch[1]})`)
        }
      }
    }

    expect(invalidIds, `Unknown icon registry ids: ${invalidIds.join(', ')}`).toEqual([])
    expect(missing, `Icon-only buttons missing data-icon-id: ${missing.join(', ')}`).toEqual([])
  })
})
