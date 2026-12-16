import React from 'react'

interface MarkdownTextProps {
  text: string
  className?: string
}

function isSafeLinkHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase()
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:')
  )
}

/**
 * Parses safe inline Markdown formatting (`**bold**`, `__bold__`, `*italic*`,
 * `_italic_`, `~~strike~~`, `` `code` ``, `[label](url)`) into React nodes.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const pattern =
    /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|~~[^~\n]+?~~|`[^`\n]+?`|\*[^*\n]+?\*|_[^_\n]+?_|\[[^\]]+?\]\([^)\s]+?\))/g
  const nodes: React.ReactNode[] = []
  let lastIndex = 0
  let partIdx = 0

  for (const match of text.matchAll(pattern)) {
    const idx = match.index ?? 0
    if (idx > lastIndex) {
      nodes.push(text.slice(lastIndex, idx))
    }
    const token = match[0]
    const k = `${keyPrefix}-${partIdx++}`

    if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push(
        <strong key={k} className="font-bold">
          {renderInline(token.slice(2, -2), k)}
        </strong>
      )
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={k} className="line-through opacity-75">
          {renderInline(token.slice(2, -2), k)}
        </del>
      )
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={k}
          className="px-1.5 py-0.5 rounded bg-[var(--color-bg)] border border-[var(--color-line)] font-mono text-[0.88em]"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      nodes.push(
        <em key={k} className="italic">
          {renderInline(token.slice(1, -1), k)}
        </em>
      )
    } else if (token.startsWith('[')) {
      const splitIdx = token.indexOf('](')
      const label = splitIdx > 1 ? token.slice(1, splitIdx) : token
      const href = splitIdx > 1 ? token.slice(splitIdx + 2, -1) : ''
      if (isSafeLinkHref(href)) {
        nodes.push(
          <a
            key={k}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--color-accent)] underline underline-offset-2 hover:opacity-85"
          >
            {label}
          </a>
        )
      } else {
        nodes.push(token)
      }
    } else {
      nodes.push(token)
    }

    lastIndex = idx + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes
}

/**
 * Lightweight, XSS-safe Markdown renderer for Reading View text answers and highlights.
 */
export const MarkdownText: React.FC<MarkdownTextProps> = ({
  text,
  className = 'text-[15px] leading-relaxed text-[var(--color-ink)] break-words space-y-2',
}) => {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0
  let blockIdx = 0

  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line)
    if (headingMatch) {
      const level = headingMatch[1].length
      const content = renderInline(headingMatch[2], `h-${blockIdx}`)
      const sizeClass =
        level === 1 ? 'text-lg font-extrabold' : level === 2 ? 'text-base font-bold' : 'text-sm font-bold'
      blocks.push(
        <div key={`b-${blockIdx++}`} className={`${sizeClass} text-[var(--color-ink)] pt-0.5`}>
          {content}
        </div>
      )
      i++
      continue
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''))
        i++
      }
      blocks.push(
        <blockquote
          key={`b-${blockIdx++}`}
          className="pl-3 border-l-2 border-[var(--color-accent)]/60 text-[var(--color-ink-soft)] italic space-y-1"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql, `q-${blockIdx}-${qi}`)}</p>
          ))}
        </blockquote>
      )
      continue
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={`b-${blockIdx++}`} className="list-disc pl-5 space-y-1">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `ul-${blockIdx}-${li}`)}</li>
          ))}
        </ul>
      )
      continue
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push(
        <ol key={`b-${blockIdx++}`} className="list-decimal pl-5 space-y-1">
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `ol-${blockIdx}-${li}`)}</li>
          ))}
        </ol>
      )
      continue
    }

    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i])
      i++
    }
    blocks.push(
      <p key={`b-${blockIdx++}`}>
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInline(pl, `p-${blockIdx}-${pi}`)}
          </React.Fragment>
        ))}
      </p>
    )
  }

  return <div className={className}>{blocks}</div>
}
