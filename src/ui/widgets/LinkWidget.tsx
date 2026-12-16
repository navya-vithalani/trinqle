import React from 'react'
import { ExternalLink, Link2 } from 'lucide-react'
import type { LinkAnswerValue } from '../../data/types'
import { getIconAriaLabel } from '../../core/iconRegistry'

interface LinkWidgetProps {
  label: string
  value: LinkAnswerValue | undefined
  onChange: (val: LinkAnswerValue | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

function isSafeOpenableUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim()
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)
}

export const LinkWidget: React.FC<LinkWidgetProps> = ({
  label,
  value,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const url = value?.url ?? ''
  const title = value?.title ?? ''
  const canOpen = isSafeOpenableUrl(url)

  const emit = (nextUrl: string, nextTitle: string) => {
    if (!nextUrl.trim() && !nextTitle.trim()) {
      onChange(undefined)
      return
    }
    onChange({
      url: nextUrl,
      ...(nextTitle.trim() ? { title: nextTitle } : {}),
    })
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Link2 size={14} className="text-[var(--color-accent)] shrink-0" />
          <span className={`text-xs leading-tight break-words ${labelClass}`}>{label}</span>
        </div>
        {canOpen && (
          <a
            href={url.trim()}
            target="_blank"
            rel="noopener noreferrer"
            data-icon-id="link_open"
            aria-label={getIconAriaLabel('link_open')}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[10px] font-semibold text-[var(--color-accent)]"
          >
            <ExternalLink size={11} />
            <span>Open</span>
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <input
          type="url"
          disabled={disabled}
          value={url}
          placeholder="https://..."
          onChange={(e) => emit(e.target.value, title)}
          className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
        />
        <input
          type="text"
          disabled={disabled}
          value={title}
          placeholder="Optional title"
          onChange={(e) => emit(url, e.target.value)}
          className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
        />
      </div>
    </div>
  )
}
