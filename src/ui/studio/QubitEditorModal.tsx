import React, { useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { QubitMeaningChangeError } from '../../data/repositories'
import type {
  Item,
  Library,
  LibraryQubitConfig,
  NumberAggregate,
  NumberQubitConfig,
  Qubit,
  QubitConfig,
  QubitKind,
  QubitLevel,
  ScaleDisplayType,
  ScaleQubitConfig,
  ShowWhenRule,
  TextQubitConfig,
  TimeAcceptField,
  TimeQubitConfig,
  VideoQubitConfig,
  VoiceQubitConfig,
} from '../../data/types'
import type { TimeAnchor } from '../../core/timeValue'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { ShowWhenEditor } from './ShowWhenEditor'

export interface QubitDraftInput {
  title: string
  kind: QubitKind
  level: QubitLevel
  config: QubitConfig
  inherit: boolean
  showInCalendar: boolean
  showOnCycle: boolean
  showWhen?: ShowWhenRule
}

interface QubitEditorModalProps {
  isOpen: boolean
  initialQubit?: Qubit | null
  siblingQubits: Qubit[]
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
  showCycleOption: boolean
  onClose: () => void
  onSave: (input: QubitDraftInput) => Promise<void>
  onRetireAndCreate: (input: QubitDraftInput) => Promise<void>
}

const QUBIT_KINDS: Array<{ kind: QubitKind; label: string }> = [
  { kind: 'yesno', label: 'Yes / No' },
  { kind: 'scale', label: 'Scale' },
  { kind: 'number', label: 'Number' },
  { kind: 'text', label: 'Text' },
  { kind: 'time', label: 'Time' },
  { kind: 'library', label: 'Library' },
  { kind: 'photo', label: 'Photo' },
  { kind: 'video', label: 'Video (30s)' },
  { kind: 'voice', label: 'Voice (5m)' },
  { kind: 'link', label: 'Link' },
]

export const QubitEditorModal: React.FC<QubitEditorModalProps> = ({
  isOpen,
  initialQubit,
  siblingQubits,
  libraries,
  itemsByLibrary,
  showCycleOption,
  onClose,
  onSave,
  onRetireAndCreate,
}) => {
  const [title, setTitle] = useState(initialQubit?.title ?? '')
  const [kind, setKind] = useState<QubitKind>(initialQubit?.kind ?? 'yesno')
  const [level, setLevel] = useState<QubitLevel>(initialQubit?.level ?? 'core')
  const [inherit, setInherit] = useState(initialQubit?.inherit ?? false)
  const [showInCalendar, setShowInCalendar] = useState(Boolean(initialQubit?.showInCalendar))
  const [showOnCycle, setShowOnCycle] = useState(Boolean(initialQubit?.showOnCycle))
  const [showWhen, setShowWhen] = useState<ShowWhenRule | undefined>(initialQubit?.showWhen)

  // Kind configs
  const initCfg = (initialQubit?.config ?? {}) as Record<string, unknown>
  const [scaleDisplay, setScaleDisplay] = useState<ScaleDisplayType>(
    (initCfg.display as ScaleDisplayType) ?? 'stars'
  )
  const [numUnit, setNumUnit] = useState<string>(String(initCfg.unit ?? ''))
  const [numMin, setNumMin] = useState<string>(
    initCfg.min !== undefined ? String(initCfg.min) : ''
  )
  const [numMax, setNumMax] = useState<string>(
    initCfg.max !== undefined ? String(initCfg.max) : ''
  )
  const [numStep, setNumStep] = useState<string>(
    initCfg.step !== undefined ? String(initCfg.step) : ''
  )
  const [numAggregate, setNumAggregate] = useState<NumberAggregate>(
    (initCfg.aggregate as NumberAggregate) ?? 'sum'
  )
  const [textMultiline, setTextMultiline] = useState<boolean>(initCfg.multiline !== false)
  const [textTags, setTextTags] = useState<boolean>(initCfg.tags !== false)
  const [timeAccepts, setTimeAccepts] = useState<TimeAcceptField[]>(
    (initCfg.accepts as TimeAcceptField[]) ?? ['start', 'end', 'duration', 'at']
  )
  const [timeAnchor, setTimeAnchor] = useState<TimeAnchor>(
    (initCfg.anchor as TimeAnchor) ?? 'startsOnDay'
  )
  const [timeSnap, setTimeSnap] = useState<string>(
    initCfg.snapMinutes !== undefined ? String(initCfg.snapMinutes) : ''
  )
  const [libraryId, setLibraryId] = useState<string>(
    (initCfg.libraryId as string) || libraries[0]?.id || ''
  )
  const [libMulti, setLibMulti] = useState<boolean>(Boolean(initCfg.multi))
  const [libCreatable, setLibCreatable] = useState<boolean>(initCfg.creatable !== false)
  const [videoMaxSec, setVideoMaxSec] = useState<number>(
    Math.min(30, Number(initCfg.maxSeconds ?? 30))
  )
  const [voiceMaxSec, setVoiceMaxSec] = useState<number>(
    Math.min(300, Number(initCfg.maxSeconds ?? 300))
  )

  const [meaningConflictMsg, setMeaningConflictMsg] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  if (!isOpen) return null

  const buildDraftInput = (): QubitDraftInput => {
    let config: QubitConfig = {}
    if (kind === 'scale') {
      config = { display: scaleDisplay } satisfies ScaleQubitConfig
    } else if (kind === 'number') {
      config = {
        unit: numUnit.trim() || undefined,
        min: numMin !== '' ? Number(numMin) : undefined,
        max: numMax !== '' ? Number(numMax) : undefined,
        step: numStep !== '' ? Number(numStep) : undefined,
        aggregate: numAggregate,
      } satisfies NumberQubitConfig
    } else if (kind === 'text') {
      config = { multiline: textMultiline, tags: textTags } satisfies TextQubitConfig
    } else if (kind === 'time') {
      config = {
        accepts: timeAccepts.length ? timeAccepts : ['start', 'end', 'duration', 'at'],
        anchor: timeAnchor,
        snapMinutes: timeSnap !== '' ? Number(timeSnap) : undefined,
      } satisfies TimeQubitConfig
    } else if (kind === 'library') {
      config = {
        libraryId,
        multi: libMulti,
        creatable: libCreatable,
      } satisfies LibraryQubitConfig
    } else if (kind === 'video') {
      config = { maxSeconds: Math.min(30, Math.max(1, videoMaxSec || 30)) } satisfies VideoQubitConfig
    } else if (kind === 'voice') {
      config = { maxSeconds: Math.max(1, voiceMaxSec || 300) } satisfies VoiceQubitConfig
    }
    return {
      title: title.trim(),
      kind,
      level,
      config,
      inherit,
      showInCalendar,
      showOnCycle,
      showWhen,
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    setMeaningConflictMsg(null)
    try {
      await onSave(buildDraftInput())
      onClose()
    } catch (err) {
      if (err instanceof QubitMeaningChangeError) {
        setMeaningConflictMsg(err.message)
      } else {
        setMeaningConflictMsg(err instanceof Error ? err.message : 'Unable to save qubit.')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmRetireAndCreate = async () => {
    setSaving(true)
    try {
      await onRetireAndCreate(buildDraftInput())
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const otherSiblings = siblingQubits.filter((q) => q.id !== initialQubit?.id)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={initialQubit ? 'Edit qubit' : 'New qubit'}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--color-surface)] border border-[var(--color-line)] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--color-ink)]">
            {initialQubit ? 'Edit qubit' : 'New qubit'}
          </h2>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close')}
            className="p-2 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
          >
            <X size={16} />
          </button>
        </div>

        <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
          Qubit title
          <input
            type="text"
            required
            value={title}
            placeholder="e.g. Duration, Mood, Notes..."
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-[var(--color-ink-soft)]">
            Kind
            <select
              value={kind}
              onChange={(e) => {
                const nextKind = e.target.value as QubitKind
                setKind(nextKind)
                if (!initialQubit) {
                  setInherit(nextKind === 'time' || nextKind === 'library')
                }
              }}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs text-[var(--color-ink)]"
            >
              {QUBIT_KINDS.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-[var(--color-ink-soft)]">
            Level
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as QubitLevel)}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs text-[var(--color-ink)]"
            >
              <option value="core">Core</option>
              <option value="extra">Extra</option>
            </select>
          </label>
        </div>

        {/* Kind-specific settings */}
        {kind === 'scale' && (
          <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
            Scale display
            <select
              value={scaleDisplay}
              onChange={(e) => setScaleDisplay(e.target.value as ScaleDisplayType)}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs text-[var(--color-ink)]"
            >
              <option value="stars">Stars (5)</option>
              <option value="faces">Faces (5)</option>
              <option value="blocks">Blocks (10)</option>
              <option value="slider">Slider (10)</option>
            </select>
          </label>
        )}

        {kind === 'number' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3">
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Unit
              <input
                type="text"
                value={numUnit}
                placeholder="e.g. km, pages"
                onChange={(e) => setNumUnit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
            </label>
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Day rollup
              <select
                value={numAggregate}
                onChange={(e) => setNumAggregate(e.target.value as NumberAggregate)}
                className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
              >
                <option value="sum">Sum across entries</option>
                <option value="avg">Average across entries</option>
                <option value="last">Last entry</option>
              </select>
            </label>
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Step
              <input
                type="number"
                value={numStep}
                placeholder="1"
                onChange={(e) => setNumStep(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
            </label>
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Min
              <input
                type="number"
                value={numMin}
                onChange={(e) => setNumMin(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
            </label>
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Max
              <input
                type="number"
                value={numMax}
                onChange={(e) => setNumMax(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
            </label>
          </div>
        )}

        {kind === 'text' && (
          <div className="space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-xs">
            <label className="flex items-center justify-between text-[var(--color-ink)]">
              <span>Multiline notes</span>
              <input
                type="checkbox"
                checked={textMultiline}
                onChange={(e) => setTextMultiline(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between text-[var(--color-ink)]">
              <span>Enable library tagging inside text</span>
              <input
                type="checkbox"
                checked={textTags}
                onChange={(e) => setTextTags(e.target.checked)}
              />
            </label>
          </div>
        )}

        {kind === 'time' && (
          <div className="space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-xs">
            <div>
              <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)] mb-1">
                Accepted time fields
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['start', 'end', 'duration', 'at'] as TimeAcceptField[]).map((f) => {
                  const selected = timeAccepts.includes(f)
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() =>
                        setTimeAccepts((prev) =>
                          selected ? prev.filter((x) => x !== f) : [...prev, f]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                        selected
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                          : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)]'
                      }`}
                    >
                      {f === 'at' ? 'Point' : f}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                Duration anchor
                <select
                  value={timeAnchor}
                  onChange={(e) => setTimeAnchor(e.target.value as TimeAnchor)}
                  className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                >
                  <option value="startsOnDay">Starts on day</option>
                  <option value="endsOnDay">Ends on day (e.g. wake)</option>
                </select>
              </label>
              <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                Snap (minutes)
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={timeSnap}
                  placeholder="Optional"
                  onChange={(e) => setTimeSnap(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                />
              </label>
            </div>
          </div>
        )}

        {kind === 'library' && (
          <div className="space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-xs">
            <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Library
              <select
                value={libraryId}
                onChange={(e) => setLibraryId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1.5 text-xs text-[var(--color-ink)]"
              >
                {libraries.map((lib) => (
                  <option key={lib.id} value={lib.id}>
                    {lib.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between text-[var(--color-ink)]">
              <span>Allow multiple picks</span>
              <input
                type="checkbox"
                checked={libMulti}
                onChange={(e) => setLibMulti(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between text-[var(--color-ink)]">
              <span>Allow creating new items while filling</span>
              <input
                type="checkbox"
                checked={libCreatable}
                onChange={(e) => setLibCreatable(e.target.checked)}
              />
            </label>
          </div>
        )}

        {kind === 'video' && (
          <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
            Max clip length (seconds, up to 30s)
            <input
              type="number"
              min={1}
              max={30}
              value={videoMaxSec}
              onChange={(e) => setVideoMaxSec(Math.min(30, Number(e.target.value) || 30))}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
            />
          </label>
        )}

        {kind === 'voice' && (
          <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
            Max note length (seconds, up to 300s)
            <input
              type="number"
              min={5}
              max={300}
              value={voiceMaxSec}
              onChange={(e) => setVoiceMaxSec(Math.min(300, Number(e.target.value) || 300))}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
            />
          </label>
        )}

        {kind === 'link' && (
          <p className="text-[11px] text-[var(--color-ink-soft)] rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5">
            Stores a URL and optional user title locally — Trinqle never fetches link previews.
          </p>
        )}

        {/* Flags */}
        <div className="space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-xs">
          <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
            <span>Inherit value from parent entry when empty</span>
            <input
              type="checkbox"
              checked={inherit}
              onChange={(e) => setInherit(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
            <span>Show in Calendar layer</span>
            <input
              type="checkbox"
              checked={showInCalendar}
              onChange={(e) => setShowInCalendar(e.target.checked)}
            />
          </label>
          {showCycleOption && (
            <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
              <span>Show on Cycle screen</span>
              <input
                type="checkbox"
                checked={showOnCycle}
                onChange={(e) => setShowOnCycle(e.target.checked)}
              />
            </label>
          )}
        </div>

        <ShowWhenEditor
          value={showWhen}
          targetKind="qubit"
          candidateQubits={otherSiblings}
          itemsByLibrary={itemsByLibrary}
          showCycleOption={showCycleOption}
          onChange={setShowWhen}
        />

        {meaningConflictMsg && (
          <div className="rounded-2xl border border-[var(--color-warn)] bg-[var(--color-bg)] p-3 space-y-2">
            <div className="flex items-start gap-2 text-xs text-[var(--color-ink)]">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-[var(--color-warn)]" />
              <div>
                <p className="font-bold">Changing qubit meaning is blocked</p>
                <p className="text-[11px] text-[var(--color-ink-soft)] mt-0.5">
                  {meaningConflictMsg}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmRetireAndCreate()}
                className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                Retire old &amp; create new
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-45"
          >
            {saving ? 'Saving...' : initialQubit ? 'Save qubit' : 'Create qubit'}
          </button>
        </div>
      </form>
    </div>
  )
}
