import React, { useState, useEffect, useCallback } from 'react'
import { X, BookOpen, Plus, Check } from 'lucide-react'
import type { Chapter, ReflectionBlock } from '../../data/types'
import { ChapterRepository } from '../../data/repositories'
import { LIMITS } from '../../core/limits'
import { generateUUIDv7 } from '../../core/ids'
import { TextWidget } from '../widgets/TextWidget'

interface ReflectionsSheetProps {
  isOpen: boolean
  chapter: Chapter
  onClose: () => void
}

// STOPGAP: Replaced by Chapter screen in Feature 17
export const ReflectionsSheet: React.FC<ReflectionsSheetProps> = ({
  isOpen,
  chapter,
  onClose,
}) => {
  const [blocks, setBlocks] = useState<ReflectionBlock[]>(chapter.reflections?.blocks || [])
  const [newPromptLabel, setNewPromptLabel] = useState('')
  const [isAddingPrompt, setIsAddingPrompt] = useState(false)
  const [savedBadge, setSavedBadge] = useState(false)

  const loadReflections = useCallback(async () => {
    const chapterRepo = new ChapterRepository()
    const loaded = await chapterRepo.getReflections(chapter.id)
    setBlocks(loaded.blocks)
  }, [chapter.id])

  useEffect(() => {
    if (isOpen) {
      loadReflections()
    }
  }, [isOpen, loadReflections])

  const persistBlocks = async (nextBlocks: ReflectionBlock[]) => {
    const chapterRepo = new ChapterRepository()
    const saved = await chapterRepo.saveReflections(chapter.id, nextBlocks)
    setBlocks(saved.blocks)
    setSavedBadge(true)
    setTimeout(() => setSavedBadge(false), 1500)
  }

  const handleTextChange = async (blockId: string, text: string) => {
    const now = Date.now()
    const nextBlocks = blocks.map((b) =>
      b.id === blockId ? { ...b, text, updatedAt: now } : b
    )
    setBlocks(nextBlocks)
    await persistBlocks(nextBlocks)
  }

  const handleAddBlock = async () => {
    if (!newPromptLabel.trim() || blocks.length >= LIMITS.MAX_REFLECTION_BLOCKS) return
    const now = Date.now()
    const newBlock: ReflectionBlock = {
      id: generateUUIDv7(now),
      kind: 'custom',
      title: newPromptLabel.trim(),
      text: '',
      order: blocks.length,
      createdAt: now,
      updatedAt: now,
    }
    const nextBlocks = [...blocks, newBlock]
    setNewPromptLabel('')
    setIsAddingPrompt(false)
    await persistBlocks(nextBlocks)
  }

  if (!isOpen) return null

  const answeredCount = blocks.filter((b) => b.text.trim().length > 0).length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-[var(--color-surface)] w-full max-w-lg max-h-[90vh] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b-2 border-[var(--color-line)] flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <BookOpen size={18} className="text-[var(--color-accent)]" />
            <div>
              <h2 className="font-bold text-sm text-[var(--color-ink)]">
                Chapter Reflections
              </h2>
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                {answeredCount} of {blocks.length} written • Autosaved
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {savedBadge && (
              <span className="text-[10px] text-emerald-600 font-bold flex items-center space-x-1">
                <Check size={12} />
                <span>Saved</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/50 active:scale-95"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Reflections List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <p className="text-xs text-[var(--color-ink-soft)]">
            Reflections can be written gradually throughout this chapter and will be frozen in the Storybook when the chapter closes.
          </p>

          <div className="p-3.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-xs uppercase tracking-wider text-[var(--color-ink)]">
                Reflection Blocks
              </h4>
              <button
                type="button"
                onClick={() => setIsAddingPrompt(true)}
                className="flex items-center space-x-1 text-[11px] font-semibold text-[var(--color-accent)] active:scale-95"
              >
                <Plus size={13} />
                <span>Add Reflection</span>
              </button>
            </div>

            {blocks.length === 0 && !isAddingPrompt && (
              <p className="text-xs text-[var(--color-ink-soft)] italic">
                No reflection blocks yet. Tap Add Reflection to start one.
              </p>
            )}

            {blocks.map((block) => (
              <TextWidget
                key={block.id}
                label={block.title}
                value={block.text}
                maxLength={LIMITS.REFLECTION_TEXT}
                onChange={(v) => handleTextChange(block.id, v)}
              />
            ))}

            {isAddingPrompt && (
              <div className="p-2.5 rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] space-y-2">
                <input
                  type="text"
                  maxLength={LIMITS.REFLECTION_TITLE}
                  placeholder="Enter reflection title..."
                  value={newPromptLabel}
                  onChange={(e) => setNewPromptLabel(e.target.value)}
                  className="w-full p-2 text-xs rounded border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)]"
                />
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={handleAddBlock}
                    className="py-1 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-white text-xs font-semibold"
                  >
                    Save Block
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingPrompt(false)
                      setNewPromptLabel('')
                    }}
                    className="py-1 px-3 rounded-[var(--radius-pill)] text-xs text-[var(--color-ink-soft)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t-2 border-[var(--color-line)] bg-[var(--color-surface)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-5 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-white font-bold text-xs active:scale-95"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
