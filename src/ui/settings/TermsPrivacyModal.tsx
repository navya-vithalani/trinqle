import React from 'react'
import { ShieldCheck, Lock, CloudOff, Bell, FileWarning, HeartHandshake, X, Compass } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface TermsPrivacyModalProps {
  isOpen: boolean
  onClose: () => void
  onOpenIconGuide?: () => void
}

export const TermsPrivacyModal: React.FC<TermsPrivacyModalProps> = ({
  isOpen,
  onClose,
  onOpenIconGuide,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Terms and Privacy"
    >
      <div className="w-full max-w-[440px] max-h-[88vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden">
        <header className="px-4 py-3 border-b border-[var(--color-line)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-[var(--color-accent)] shrink-0" />
            <h2 className="text-sm font-extrabold text-[var(--color-ink)]">Terms and Privacy</h2>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close', { subject: 'Terms and Privacy' })}
            className="p-1.5 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)]"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs text-[var(--color-ink)] leading-relaxed">
          <section className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1.5">
            <h3 className="font-extrabold flex items-center gap-1.5 text-[var(--color-ink)]">
              <CloudOff size={14} className="text-[var(--color-accent)] shrink-0" />
              <span>What is stored where</span>
            </h3>
            <p className="text-[var(--color-ink-soft)]">
              Your journal entries, forms, tags, cycle logs, photos, and Storybooks stay strictly inside
              your browser’s local database (IndexedDB) on this device. Trinqle creates no account, runs no
              cloud sync, includes zero analytics trackers, and never sends your writing to AI models.
            </p>
          </section>

          <section className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1.5">
            <h3 className="font-extrabold flex items-center gap-1.5 text-[var(--color-ink)]">
              <Bell size={14} className="text-[var(--color-accent)] shrink-0" />
              <span>Optional reminder notifications</span>
            </h3>
            <p className="text-[var(--color-ink-soft)]">
              If you opt in to Web Push reminders, the notification relay stores only your browser’s push
              subscription address (endpoint &amp; key) and your chosen reminder schedule time so it can wake
              the notification prompt. No journal text, chapter titles, cycle dates, or personal metrics are
              ever uploaded.
            </p>
          </section>

          <section className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1.5">
            <h3 className="font-extrabold flex items-center gap-1.5 text-[var(--color-ink)]">
              <Lock size={14} className="text-[var(--color-accent)] shrink-0" />
              <span>Backups are your responsibility</span>
            </h3>
            <p className="text-[var(--color-ink-soft)]">
              Because there is no account or remote server copy, Trinqle cannot recover lost data if your
              browser storage is cleared, your device is reset, or you forget your PIN lock recovery answer.
              Save Full Backup ZIP files regularly in Profile &rarr; Backup &amp; Data Export.
            </p>
          </section>

          <section className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1.5">
            <h3 className="font-extrabold flex items-center gap-1.5 text-[var(--color-ink)]">
              <HeartHandshake size={14} className="text-[var(--color-accent)] shrink-0" />
              <span>Not medical advice &amp; no warranty</span>
            </h3>
            <p className="text-[var(--color-ink-soft)]">
              Trinqle is provided &ldquo;as is&rdquo; without warranty for personal journaling and self-reflection.
              Menstrual cycle predictions and on-device insights are informational estimates based only on your
              logged entries. Never rely on cycle estimates for contraception or medical decisions.
            </p>
          </section>

          <div className="p-2.5 rounded-[var(--radius-m)] border border-dashed border-[var(--color-line)] text-[11px] text-[var(--color-ink-soft)] flex items-start gap-2">
            <FileWarning size={14} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
            <span>
              Plain-language draft for personal distribution. If hosting or distributing Trinqle publicly,
              have these terms reviewed for your local legal requirements.
            </span>
          </div>
        </div>

        <footer className="px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          {onOpenIconGuide ? (
            <button
              type="button"
              onClick={onOpenIconGuide}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <Compass size={14} className="text-[var(--color-accent)]" />
              <span>Icon guide</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  )
}
