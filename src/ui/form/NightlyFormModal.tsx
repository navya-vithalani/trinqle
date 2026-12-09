import React, { useState } from 'react'
import { X, Check, ChevronLeft, ChevronRight, Pencil, Droplets } from 'lucide-react'
import { getStickerById } from '../../core/stickers'
import { useSetting } from '../hooks/useSetting'
import { useBackLayer } from '../hooks/useBackLayer'
import { StickerPickerModal } from '../dialogs/StickerPickerModal'
import { CyclePopupModal } from '../cycle/CyclePopupModal'
import { useNightlyForm } from './useNightlyForm'
import { formatDateForUser } from '../../core/settings'
import { DayHeaderStep } from './DayHeaderStep'
import { FormBentoGrid } from './FormBentoGrid'

interface NightlyFormModalProps {
  isOpen: boolean
  date: string
  chapterId: string
  todayLogicalDate: string
  readOnly?: boolean
  lockedClosed?: boolean
  initialPartId?: string
  timeFormat?: '12h' | '24h'
  onClose: () => void
  onSaved: () => void
  onCycleChanged?: () => void
  onOpenCyclePage?: () => void
}

export const NightlyFormModal: React.FC<NightlyFormModalProps> = ({
  isOpen,
  date,
  chapterId,
  todayLogicalDate,
  readOnly = false,
  lockedClosed = false,
  initialPartId,
  timeFormat = '12h',
  onClose,
  onSaved,
  onCycleChanged,
  onOpenCyclePage,
}) => {
  const [isStickerPickerOpen, setIsStickerPickerOpen] = useState(false)
  const [isCyclePopupOpen, setIsCyclePopupOpen] = useState(false)
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false)
  const [dayIdentifiers] = useSetting('dayIdentifiers')
  const [modules] = useSetting('modules')
  const [cyclePredictions] = useSetting('cyclePredictions')

  const form = useNightlyForm({
    isOpen,
    date,
    chapterId,
    todayLogicalDate,
    readOnly,
    lockedClosed,
    initialPartId,
    onSaved,
    onClose,
  })

  useBackLayer(
    isOpen,
    () => {
      if (form.hasUnsavedChanges) {
        setDiscardPromptOpen(true)
      } else {
        onClose()
      }
    },
    { scrollLock: true }
  )
  useBackLayer(discardPromptOpen, () => setDiscardPromptOpen(false), { scrollLock: true })

  if (!isOpen) return null

  const selectedSticker = form.stickerId
    ? getStickerById(form.stickerId, form.customStickers)
    : undefined

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md max-h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl animate-scale-up">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="flex items-center space-x-2">
            <span className="text-sm font-bold text-[var(--color-ink)]">{formatDateForUser(date)}</span>
            {form.isBackfill && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-warn)]/20 text-[var(--color-warn)] font-bold border border-[var(--color-warn)]/50">
                Backfill
              </span>
            )}
            {form.existingDayRecord?.editedAt && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-accent2)]/20 text-[var(--color-ink)] font-bold border border-[var(--color-accent2)]">
                Edited
              </span>
            )}
            {form.isReadOnly && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-line)] text-[var(--color-ink-soft)] font-semibold">
                {lockedClosed ? 'Archived (Read-Only)' : 'Browse Mode'}
              </span>
            )}
          </div>

          <div className="flex items-center space-x-1.5">
            {form.isReadOnly && !lockedClosed && (
              <button
                type="button"
                onClick={() => form.setIsReadOnly(false)}
                className="flex items-center space-x-1 px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 shadow-xs"
              >
                <Pencil size={11} />
                <span>Edit</span>
              </button>
            )}

            {!form.isReadOnly && form.existingDayRecord && (
              <button
                type="button"
                onClick={form.attemptSave}
                className="flex items-center space-x-1 px-3 py-1 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95 shadow-xs"
              >
                <Check size={12} />
                <span>Save</span>
              </button>
            )}

            {modules.cycle && !form.isReadOnly && !lockedClosed && (
              <button
                type="button"
                data-icon-id="cycle_quick_log"
                aria-label="Log cycle or period"
                title="Log cycle or period"
                onClick={() => {
                  form.saveDraftNow()
                  setIsCyclePopupOpen(true)
                }}
                className={`p-1.5 rounded-full active:scale-95 transition-colors ${
                  form.cycleActive
                    ? 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'
                    : 'text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)] hover:text-[var(--color-danger)]'
                }`}
              >
                <Droplets size={16} />
              </button>
            )}

            <button
              type="button"
              data-icon-id="modal_close"
              onClick={() => {
                if (form.existingDayRecord && form.hasUnsavedChanges) {
                  setDiscardPromptOpen(true)
                } else {
                  onClose()
                }
              }}
              aria-label="Close form"
              className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)] active:scale-95"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Validation nudge banner when Save is pressed with incomplete core parts */}
        {form.validationMessage && (
          <div className="px-4 py-1.5 bg-[var(--color-accent)]/12 border-b border-[var(--color-accent)]/30 text-[11px] font-semibold text-[var(--color-accent)]">
            {form.validationMessage}
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {form.isLoading ? (
            <div className="py-12 text-center text-xs text-[var(--color-ink-soft)]">
              Loading form...
            </div>
          ) : form.step === 'header' ? (
            <DayHeaderStep
              isReadOnly={form.isReadOnly}
              title={form.title}
              setTitle={(val) => {
                form.setValidationMessage(null)
                form.setTitle(val)
              }}
              highlights={form.highlights}
              setHighlights={form.setHighlights}
              selectedSticker={selectedSticker}
              onOpenStickerPicker={() => setIsStickerPickerOpen(true)}
              dayRating={form.dayRating}
              setDayRating={(r) => {
                form.setValidationMessage(null)
                form.setDayRating(r)
              }}
              showValidation={form.showHeaderValidation}
              showStickerTile={dayIdentifiers.sticker}
              showWordChip={dayIdentifiers.word}
              showColourChip={dayIdentifiers.colour}
              wordItemId={form.wordItemId}
              setWordItemId={form.setWordItemId}
              wordItems={form.wordItems}
              onCreateWord={form.addWordItem}
              colorKey={form.colorKey}
              setColorKey={form.setColorKey}
            />
          ) : (
            <FormBentoGrid
              sections={form.sections}
              questions={form.questions}
              parts={form.parts}
              visibleSectionGroups={form.visibleSectionGroups}
              activeSectionId={form.activeSectionId}
              onSelectSection={form.setActiveSectionId}
              currentAnswerArray={form.currentAnswerArray}
              answersMap={form.answersMap}
              repeatingSessions={form.repeatingSessions}
              activeSessionIndex={form.activeSessionIndex}
              setActiveSessionIndex={form.setActiveSessionIndex}
              date={date}
              chapterId={chapterId}
              cycleActive={form.cycleActive}
              chapterBounds={form.chapterBounds}
              timeFormat={timeFormat}
              isReadOnly={form.isReadOnly}
              overlappingQuestionIds={form.overlappingQuestionIds}
              pulsingPartId={form.pulsingPartId}
              onAnswerChange={form.handleAnswerChange}
              onAddSession={form.addSession}
              onRemoveSession={form.removeSession}
            />
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="p-3 border-t-2 border-[var(--color-line)] bg-[var(--color-surface)]">
          {form.step === 'questions' ? (() => {
            const currentSectionIdx = form.visibleSectionGroups.findIndex(
              (g) => g.id === form.activeSectionId
            )
            const hasPrevSection = currentSectionIdx > 0
            const hasNextSection =
              currentSectionIdx >= 0 && currentSectionIdx < form.visibleSectionGroups.length - 1

            return (
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    if (hasPrevSection) {
                      form.setActiveSectionId(form.visibleSectionGroups[currentSectionIdx - 1].id)
                    } else {
                      form.setStep('header')
                    }
                  }}
                  className="py-2.5 px-4 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] font-semibold text-xs text-[var(--color-ink)] flex items-center space-x-1 active:scale-95"
                >
                  <ChevronLeft size={16} />
                  <span>Back</span>
                </button>

                {hasNextSection ? (
                  <button
                    type="button"
                    onClick={() =>
                      form.setActiveSectionId(form.visibleSectionGroups[currentSectionIdx + 1].id)
                    }
                    className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs sticker-button flex items-center justify-center space-x-1 active:scale-95"
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                ) : form.isReadOnly ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink,white)] font-bold text-xs sticker-button active:scale-95"
                  >
                    Done
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={form.attemptSave}
                    className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs sticker-button flex items-center justify-center space-x-1 active:scale-95"
                  >
                    <Check size={15} />
                    <span>Complete</span>
                  </button>
                )}
              </div>
            )
          })() : (
            <div className="flex items-center space-x-2">
              {form.existingDayRecord && !form.isReadOnly && (
                <button
                  type="button"
                  onClick={form.attemptSave}
                  className="py-2.5 px-4 rounded-[var(--radius-pill)] border-2 border-[var(--color-accent)] bg-[var(--color-surface)] font-bold text-xs text-[var(--color-accent)] active:scale-95"
                >
                  Save changes
                </button>
              )}
              <button
                type="button"
                onClick={() => form.setStep('questions')}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs sticker-button flex items-center justify-center space-x-1 active:scale-95"
              >
                <span>Continue to form</span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Image-only Sticker Picker Modal */}
      <StickerPickerModal
        isOpen={isStickerPickerOpen}
        selectedStickerId={form.stickerId}
        onClose={() => {
          setIsStickerPickerOpen(false)
          form.reloadStickers()
        }}
        onSelectSticker={(id) => {
          form.setStickerId(id)
          form.reloadStickers()
        }}
      />

      {/* Cycle Popup Modal (saves draft & lets user log/adjust period directly) */}
      <CyclePopupModal
        isOpen={isCyclePopupOpen && modules.cycle}
        todayLogicalDate={todayLogicalDate}
        predictionsEnabled={Boolean(cyclePredictions)}
        onClose={() => setIsCyclePopupOpen(false)}
        onChanged={async () => {
          await form.refreshCycles()
          onCycleChanged?.()
        }}
        onOpenCyclePage={() => {
          form.saveDraftNow()
          setIsCyclePopupOpen(false)
          onClose()
          onOpenCyclePage?.()
        }}
      />

      {discardPromptOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-label="Discard changes?"
        >
          <div className="w-full max-w-xs bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Discard changes?</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              You have unsaved changes in this entry. Leaving now will discard them.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDiscardPromptOpen(false)}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscardPromptOpen(false)
                  onClose()
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
