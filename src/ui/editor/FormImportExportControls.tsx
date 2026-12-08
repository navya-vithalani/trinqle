import React, { useRef, useState } from 'react'
import { Download, Upload, ShieldCheck, X } from 'lucide-react'
import { formatDateForUser } from '../../core/settings'
import { downloadOrShareFile } from '../../core/export'
import { isNativePlatform } from '../../core/native/platform'
import type { FormPack } from '../../data/types'
import { exportFormPack } from '../../data/formPack/exporter'
import { validateFormPack } from '../../data/formPack/validator'
import {
  previewFormPackEditorImport,
  importFormPackInEditor,
  type EditorPackImportPreview,
} from '../../data/formPack/importer'
import { useBackLayer } from '../hooks/useBackLayer'

interface FormImportExportControlsProps {
  effectiveDate: string
  onImported: (message: string) => void
  onNotice: (message: string) => void
}

export const FormImportExportControls: React.FC<FormImportExportControlsProps> = ({
  effectiveDate,
  onImported,
  onNotice,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [loadedPack, setLoadedPack] = useState<FormPack | null>(null)
  const [mode, setMode] = useState<'merge' | 'override'>('merge')
  const [preview, setPreview] = useState<EditorPackImportPreview | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isApplying, setIsApplying] = useState(false)
  useBackLayer(
    Boolean(preview),
    () => {
      setPreview(null)
      setLoadedPack(null)
    },
    { scrollLock: true }
  )

  const handleExport = async () => {
    try {
      const pack = await exportFormPack()
      const json = JSON.stringify(pack, null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      if (isNativePlatform()) {
        const outcome = await downloadOrShareFile('trinqle-form-pack.json', blob)
        onNotice(
          outcome === 'cancelled'
            ? 'Form pack share cancelled.'
            : 'Form pack shared (no answers included).'
        )
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'trinqle-form-pack.json'
      a.click()
      URL.revokeObjectURL(url)
      onNotice('Form pack exported (no answers included).')
    } catch {
      onNotice('Failed to export form pack.')
    }
  }

  const refreshPreview = async (pack: FormPack, targetMode: 'merge' | 'override') => {
    try {
      const p = await previewFormPackEditorImport(pack, targetMode, effectiveDate)
      setPreview(p)
      setErrorMsg(null)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to preview import.')
    }
  }

  const handleFileSelected = async (file: File) => {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const validation = validateFormPack(parsed)
      if (!validation.valid) {
        setErrorMsg(validation.errors.join('; '))
        setLoadedPack(null)
        return
      }
      const pack = parsed as FormPack
      setLoadedPack(pack)
      setMode('merge')
      await refreshPreview(pack, 'merge')
    } catch {
      setErrorMsg('Expected a valid Trinqle form-pack .json file.')
      setLoadedPack(null)
    }
  }

  const handleConfirmImport = async () => {
    if (!loadedPack) return
    setIsApplying(true)
    try {
      const summary = await importFormPackInEditor(loadedPack, mode, effectiveDate)
      setLoadedPack(null)
      setPreview(null)
      onImported(
        mode === 'override'
          ? `Form overridden (${summary.partsAdded} new parts from ${formatDateForUser(effectiveDate)}). Safety snapshot saved.`
          : `Merged ${summary.sectionsAdded} section(s), ${summary.questionsAdded} question(s), ${summary.partsAdded} part(s).`
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.')
    } finally {
      setIsApplying(false)
    }
  }

  return (
    <>
      <div className="flex items-center gap-1 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json,text/plain,application/octet-stream"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) handleFileSelected(file)
          }}
        />
        <button
          type="button"
          data-icon-id="form_import_pack"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Import form pack"
          title="Import form pack"
          className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
        >
          <Upload size={15} />
        </button>
        <button
          type="button"
          data-icon-id="form_export_pack"
          onClick={handleExport}
          aria-label="Export form pack"
          title="Export form pack"
          className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
        >
          <Download size={15} />
        </button>
      </div>

      {(loadedPack || errorMsg) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-3.5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                {loadedPack ? `Import "${loadedPack.name}"` : 'Import form pack'}
              </h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close import modal"
                onClick={() => {
                  setLoadedPack(null)
                  setPreview(null)
                  setErrorMsg(null)
                }}
                className="p-1 text-[var(--color-ink-soft)]"
              >
                <X size={18} />
              </button>
            </div>

            {errorMsg ? (
              <p className="text-xs text-[var(--color-danger)] bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/35 rounded-[var(--radius-s)] p-2.5">
                {errorMsg}
              </p>
            ) : (
              loadedPack && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {(['merge', 'override'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMode(m)
                          refreshPreview(loadedPack, m)
                        }}
                        className={`py-2 rounded-[var(--radius-s)] text-xs font-bold capitalize border ${
                          mode === m
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                            : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  {preview && (
                    <div className="rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] p-3 space-y-1.5">
                      {preview.summaryLines.map((line, i) => (
                        <p key={i} className="text-xs text-[var(--color-ink)] leading-snug">
                          • {line}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-success)]">
                    <ShieldCheck size={14} className="shrink-0" />
                    <span>A full safety snapshot is taken before applying.</span>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLoadedPack(null)
                        setPreview(null)
                      }}
                      className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isApplying}
                      onClick={handleConfirmImport}
                      className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-50"
                    >
                      {isApplying ? 'Applying...' : mode === 'override' ? 'Override form' : 'Merge form'}
                    </button>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}
    </>
  )
}
