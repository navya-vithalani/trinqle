import React, { useRef } from 'react'
import { LIMITS } from '../../core/limits'
import { DictationButton } from '../voice/DictationButton'

interface TextWidgetProps {
  label: string
  value: string | undefined
  onChange: (val: string) => void
  placeholder?: string
  disabled?: boolean
  multiline?: boolean
  maxLength?: number
  isCore?: boolean
  isPulsing?: boolean
}

export const TextWidget: React.FC<TextWidgetProps> = ({
  label,
  value = '',
  onChange,
  placeholder = 'Write a note...',
  disabled,
  multiline = false,
  maxLength = multiline ? LIMITS.LONG_TEXT : LIMITS.SHORT_TEXT,
  isCore,
  isPulsing,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const showCounter = value.length >= Math.floor(maxLength * 0.85)
  const labelClass = `${isCore ? 'core-label-glow' : 'font-medium text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <span className={`text-xs ${labelClass}`}>{label}</span>
        <div className="flex items-center gap-2 shrink-0">
          {showCounter && (
            <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
              {value.length}/{maxLength}
            </span>
          )}
          {!disabled && (
            <DictationButton
              targetRef={multiline ? textareaRef : inputRef}
              value={value}
              multiline={multiline}
              maxLength={maxLength}
              onInsertText={onChange}
            />
          )}
        </div>
      </div>
      {multiline ? (
        <textarea
          ref={textareaRef}
          rows={4}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="w-full text-xs text-[var(--color-ink)] bg-[var(--color-surface)] rounded-[var(--radius-s)] p-2.5 border border-[var(--color-line)] resize-none focus:outline-none focus:border-[var(--color-accent)] leading-relaxed"
        />
      ) : (
        <input
          ref={inputRef}
          type="text"
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-9 text-xs text-[var(--color-ink)] bg-[var(--color-surface)] rounded-[var(--radius-s)] px-2.5 border border-[var(--color-line)] focus:outline-none focus:border-[var(--color-accent)]"
        />
      )}
    </div>
  )
}
