import React, { useEffect, useRef, useState } from 'react'
import { Download, FileJson, Upload, X, AlertTriangle, CheckCircle2 } from 'lucide-react'
import starterStudio from '../../content/starter-studio.json'
import { exportStudioFile } from '../../core/studioPack/exporter'
import {
  importStudioFile,
  previewStudioImport,
  type StudioImportMode,
  type StudioImportPreview,
} from '../../core/studioPack/importer'
import { downloadOrShareFile } from '../../core/export'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { loadAppSettings } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { StudioChangeSummaryModal } from './StudioChangeSummaryModal'
import type { StudioDiffResult } from './studioDraftEngine'

interface StudioImportExportModalProps {
  isOpen: boolean
  initialSample?: 'starter'
  applySettingsByDefault?: boolean
  onClose: () => void
  onImported: (message: string) => void
}

export const StudioImportExportModal: React.FC<StudioImportExportModalProps> = ({
  isOpen,
  initialSample,
  applySettingsByDefault = false,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [rawPack, setRawPack] = useState<unknown>(null)
  const [sourceLabel, setSourceLabel] = useState<string>('')
  const [mode, setMode] = useState<StudioImportMode>('add')
  const [applyScheduleSettings, setApplyScheduleSettings] = useState(applySettingsByDefault)
  const [preview, setPreview] = useState<StudioImportPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [importDiff, setImportDiff] = useState<StudioDiffResult | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  const runPreview = async (pack: unknown, targetMode: StudioImportMode) => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const p = await previewStudioImport(pack, targetMode)
      setPreview(p)
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to preview Studio file.')
      setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!isOpen) return
    if (initialSample === 'starter') {
      setRawPack(starterStudio)
      setSourceLabel('Starter Studio')
      void runPreview(starterStudio, mode)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialSample])

  if (!isOpen) return null

  const handleModeChange = (nextMode: StudioImportMode) => {
    setMode(nextMode)
    if (rawPack) {
      void runPreview(rawPack, nextMode)
    }
  }

  const handleFileChange = async (file: File) => {
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      setRawPack(parsed)
      setSourceLabel(file.name)
      await runPreview(parsed, mode)
    } catch {
      setStatusMessage('Selected file is not valid JSON.')
      setPreview(null)
    }
  }

  const handleOpenImportSummary = async () => {
    if (!rawPack || !preview?.valid) return
    const settings = await loadAppSettings()
    const effectiveDate = logicalDateFromBoundary(new Date(), settings.dayStartsAt)
    const lines: string[] = []
    if (preview.counts.jarsAdded > 0) lines.push(`Add ${preview.counts.jarsAdded} jar(s)`)
    if (preview.counts.jarsUpdated > 0) lines.push(`Update ${preview.counts.jarsUpdated} jar(s)`)
    if (preview.counts.trinketsAdded > 0) lines.push(`Add ${preview.counts.trinketsAdded} trinket(s)`)
    if (preview.counts.trinketsUpdated > 0) lines.push(`Update ${preview.counts.trinketsUpdated} trinket(s)`)
    if (preview.counts.qubitsAdded > 0) lines.push(`Add ${preview.counts.qubitsAdded} qubit(s)`)
    if (preview.counts.qubitsUpdated > 0) lines.push(`Update ${preview.counts.qubitsUpdated} qubit(s)`)
    if (preview.counts.librariesAdded > 0) lines.push(`Add ${preview.counts.librariesAdded} library(s) (${preview.counts.itemsAdded} items)`)
    if (preview.counts.librariesUpdated > 0) lines.push(`Update ${preview.counts.librariesUpdated} library(s)`)

    setImportDiff({
      effectiveDate,
      hasChanges: lines.length > 0,
      summaryLines: lines.length > 0 ? lines : [`No new changes in ${sourceLabel || 'Studio JSON'}`],
      meaningChangeWarnings: preview.qubitErrors.map((e) => `${e.path}: ${e.message}`),
      meaningConflicts: [],
    })
    setSummaryOpen(true)
  }

  const handleApplyImport = async () => {
    if (!rawPack || !preview?.valid) return
    setBusy(true)
    try {
      const result = await importStudioFile(rawPack, {
        mode,
        applySettings: applyScheduleSettings,
      })
      if (!result.success) {
        setStatusMessage(
          result.errors[0]?.message || 'Import could not be applied cleanly.'
        )
        return
      }
      const { counts } = result
      const msg = `Imported ${sourceLabel || 'Studio'}: +${counts.jarsAdded} jars, +${counts.trinketsAdded} trinkets, +${counts.qubitsAdded} qubits.`
      setSummaryOpen(false)
      onImported(msg)
      onClose()
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to import Studio JSON.')
    } finally {
      setBusy(false)
    }
  }

  const handleExport = async () => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const file = await exportStudioFile()
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
      const outcome = await downloadOrShareFile('trinqle-studio.json', blob)
      if (outcome !== 'cancelled') {
        setStatusMessage('Studio structure exported (no personal answers included).')
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to export Studio JSON.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Import or export Studio"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--color-surface)] border border-[var(--color-line)] shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-ink)]">Studio Import &amp; Export</h2>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Share structure only — personal entries and answers are never exported here.
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close')}
            className="p-2 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Export current Studio */}
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[var(--color-ink)]">Export current Studio</p>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              Saves active jars, trinkets, qubits, and libraries as JSON.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] disabled:opacity-50"
          >
            <Download size={14} />
            <span>Export JSON</span>
          </button>
        </div>

        {/* Import controls */}
        <div className="space-y-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[var(--color-ink)]">Import Studio JSON</p>
            <div className="inline-flex rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => handleModeChange('add')}
                className={`px-2.5 py-1 rounded-md ${
                  mode === 'add'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('update')}
                className={`px-2.5 py-1 rounded-md ${
                  mode === 'update'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Update
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[var(--color-ink-soft)]">
            {mode === 'add'
              ? 'Add keeps your existing setup and appends new jars, trinkets, qubits, and libraries.'
              : 'Update updates matched keys in place and skips qubits whose meaning changed.'}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleFileChange(f)
              e.target.value = ''
            }}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <Upload size={14} />
              <span>Choose file</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRawPack(starterStudio)
                setSourceLabel('Starter Studio')
                void runPreview(starterStudio, mode)
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <FileJson size={14} />
              <span>Starter Studio</span>
            </button>
          </div>
        </div>

        {/* Preview */}
        {preview && (
          <div className="space-y-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--color-ink)]">
                Preview: {sourceLabel || 'Uploaded file'}
              </span>
              {preview.valid ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-accent)]">
                  <CheckCircle2 size={13} />
                  Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-danger)]">
                  <AlertTriangle size={13} />
                  {preview.errors.length} error(s)
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[var(--color-ink-soft)]">
              <span>Jars: +{preview.counts.jarsAdded} / ~{preview.counts.jarsUpdated}</span>
              <span>Trinkets: +{preview.counts.trinketsAdded} / ~{preview.counts.trinketsUpdated}</span>
              <span>Qubits: +{preview.counts.qubitsAdded} / ~{preview.counts.qubitsUpdated}</span>
              <span>Libraries: +{preview.counts.librariesAdded} ({preview.counts.itemsAdded} items)</span>
            </div>

            {preview.counts.qubitsRejected > 0 && (
              <p className="text-[11px] text-[var(--color-warn)]">
                {preview.counts.qubitsRejected} qubit(s) rejected because changing kind/library/unit changes historical meaning. Retire and create a new qubit in Studio instead.
              </p>
            )}

            {[...preview.errors, ...preview.qubitErrors].slice(0, 5).map((issue, idx) => (
              <p key={idx} className="text-[11px] text-[var(--color-danger)]">
                {issue.path}: {issue.message}
              </p>
            ))}
            {preview.warnings.slice(0, 4).map((issue, idx) => (
              <p key={idx} className="text-[11px] text-[var(--color-ink-soft)]">
                Note ({issue.path}): {issue.message}
              </p>
            ))}

            {Boolean(
              rawPack &&
                typeof rawPack === 'object' &&
                'settings' in rawPack &&
                (rawPack as { settings?: unknown }).settings
            ) && (
              <label className="flex items-start gap-2 pt-1 text-[11px] text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyScheduleSettings}
                  onChange={(e) => setApplyScheduleSettings(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--color-line)] accent-[var(--color-accent)]"
                />
                <span>Also apply day &amp; review schedule settings from file</span>
              </label>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!preview.valid || busy}
                onClick={() => void handleOpenImportSummary()}
                className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
              >
                {busy ? 'Importing...' : `Review & ${mode === 'add' ? 'Add' : 'Update'}`}
              </button>
            </div>
          </div>
        )}

        {statusMessage && (
          <p className="text-xs text-[var(--color-ink-soft)]">{statusMessage}</p>
        )}
      </div>

      <StudioChangeSummaryModal
        isOpen={summaryOpen}
        title={`Import ${sourceLabel || 'Studio JSON'}`}
        diff={importDiff}
        isSaving={busy}
        onConfirmSave={() => void handleApplyImport()}
        onCancel={() => setSummaryOpen(false)}
      />
    </div>
  )
}
