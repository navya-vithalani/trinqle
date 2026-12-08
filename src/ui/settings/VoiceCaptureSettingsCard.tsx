import React, { useEffect, useState } from 'react'
import {
  Mic,
  Download,
  Trash2,
  ClipboardPaste,
  CheckCircle2,
  AlertCircle,
  Stethoscope,
  X,
} from 'lucide-react'
import { useSetting } from '../hooks/useSetting'
import {
  OFFLINE_MODEL_APPROX_MB,
  cancelOfflineModelDownload,
  deleteOfflineModel,
  downloadOfflineModel,
  getOfflineModelInfo,
  testGroqApiKey,
  type OfflineModelProgress,
  type OfflineModelStatus,
  type VoiceMode,
} from '../../core/voice'

import { CaptureDiagnosticsModal } from '../capture/CaptureDiagnosticsModal'

interface VoiceCaptureSettingsCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

const VOICE_MODE_OPTIONS: ReadonlyArray<{
  value: VoiceMode
  label: string
  description: string
}> = [
  {
    value: 'off',
    label: 'Off',
    description: 'Microphone button opens these settings until an engine is chosen.',
  },
  {
    value: 'offline',
    label: 'Offline only',
    description: 'Transcribes strictly on this device with the local Whisper model.',
  },
  {
    value: 'online_first',
    label: 'Online first, then offline',
    description: 'Uses Groq when online and opted in; falls back silently to local.',
  },
]

function formatMegabytes(bytes: number): string {
  if (bytes <= 0) return `~${OFFLINE_MODEL_APPROX_MB} MB`
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(1)} MB`
}

export const VoiceCaptureSettingsCard: React.FC<VoiceCaptureSettingsCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [voiceMode, setVoiceMode] = useSetting('voiceMode')
  const [onlineEnabled, setOnlineEnabled] = useSetting('voiceOnlineEnabled')
  const [savedGroqKey, setSavedGroqKey] = useSetting('voiceGroqApiKey')

  const [keyDraft, setKeyDraft] = useState('')
  const [keyDirty, setKeyDirty] = useState(false)
  const [keyTestState, setKeyTestState] = useState<{
    busy: boolean
    ok?: boolean
    message?: string
  }>({ busy: false })

  const [modelStatus, setModelStatus] = useState<OfflineModelStatus>('not_downloaded')
  const [modelCachedBytes, setModelCachedBytes] = useState(0)
  const [downloadProgress, setDownloadProgress] = useState<OfflineModelProgress | null>(null)
  const [modelError, setModelError] = useState<string | null>(null)

  useEffect(() => {
    if (!keyDirty) {
      setKeyDraft(savedGroqKey ?? '')
    }
  }, [savedGroqKey, keyDirty])

  const refreshModelInfo = async () => {
    const info = await getOfflineModelInfo()
    setModelStatus(info.status)
    setModelCachedBytes(info.cachedBytes)
  }

  useEffect(() => {
    void refreshModelInfo()
  }, [])

  const handleSaveKey = async (rawValue: string) => {
    const trimmed = rawValue.trim()
    await setSavedGroqKey(trimmed ? trimmed : null)
    setKeyDirty(false)
    onSettingsChanged?.()
  }

  const handlePasteKey = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        showToast('Clipboard paste is unavailable here')
        return
      }
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) {
        showToast('Clipboard is empty')
        return
      }
      setKeyDraft(text)
      setKeyDirty(true)
      setKeyTestState({ busy: false })
      await handleSaveKey(text)
      showToast('Groq API key saved on this device')
    } catch {
      showToast('Could not read clipboard')
    }
  }

  const handleRemoveKey = async () => {
    setKeyDraft('')
    setKeyDirty(false)
    setKeyTestState({ busy: false })
    await setSavedGroqKey(null)
    onSettingsChanged?.()
    showToast('Groq API key removed')
  }

  const handleTestKey = async () => {
    const keyToTest = keyDraft.trim() || savedGroqKey || ''
    if (!keyToTest) {
      setKeyTestState({ busy: false, ok: false, message: 'Enter a Groq API key first.' })
      return
    }
    if (keyDirty) {
      await handleSaveKey(keyToTest)
    }
    setKeyTestState({ busy: true })
    const res = await testGroqApiKey(keyToTest)
    setKeyTestState({ busy: false, ok: res.ok, message: res.message })
  }

  const handleDownloadModel = async () => {
    setModelError(null)
    setModelStatus('downloading')
    setDownloadProgress({ status: 'downloading', progressPct: 0 })
    try {
      await downloadOfflineModel((progress) => {
        setDownloadProgress(progress)
      })
      await refreshModelInfo()
      setDownloadProgress(null)
      showToast('Offline speech model ready')
    } catch (err: unknown) {
      await refreshModelInfo()
      setDownloadProgress(null)
      const message =
        err instanceof Error && err.message ? err.message : 'Download stopped.'
      if (!message.toLowerCase().includes('cancel')) {
        setModelError(message)
      } else {
        showToast('Model download paused')
      }
    }
  }

  const handleCancelDownload = () => {
    cancelOfflineModelDownload()
  }

  const handleDeleteModel = async () => {
    await deleteOfflineModel()
    setModelError(null)
    setDownloadProgress(null)
    await refreshModelInfo()
    showToast('Offline speech model deleted')
  }

  return (
    <section id="voice-capture-settings" className="sticker-card p-4 space-y-4">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Mic size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Voice and capture</h2>
      </div>

      {/* Voice Mode Selector */}
      <div className="space-y-2">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Voice dictation</span>
        <div className="space-y-1.5" role="radiogroup" aria-label="Voice dictation mode">
          {VOICE_MODE_OPTIONS.map((opt) => {
            const active = voiceMode === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={async () => {
                  await setVoiceMode(opt.value)
                  onSettingsChanged?.()
                }}
                className={`w-full text-left p-2.5 rounded-[var(--radius-m)] border-2 transition-colors ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)]/50 hover:border-[var(--color-accent)]/50'
                }`}
              >
                <span className="text-xs font-bold text-[var(--color-ink)] block">
                  {opt.label}
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)] leading-snug block mt-0.5">
                  {opt.description}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Online Transcription Opt-In & Groq Key */}
      <div className="pt-3 border-t border-[var(--color-line)] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-[var(--color-ink)] block">
              Online transcription
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)] leading-relaxed block mt-0.5">
              Your recording is sent to Groq to be turned into text. The app does not keep it.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(onlineEnabled)}
            aria-label="Online transcription"
            onClick={async () => {
              const next = !onlineEnabled
              await setOnlineEnabled(next)
              onSettingsChanged?.()
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              onlineEnabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                onlineEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="space-y-2 pl-2 border-l-2 border-[var(--color-line)]">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="groq-api-key-input"
              className="text-[11px] font-bold text-[var(--color-ink)]"
            >
              Groq API key (device-only)
            </label>
            {savedGroqKey && (
              <span className="text-[10px] font-semibold text-[var(--color-success)]">Saved</span>
            )}
          </div>
          <input
            id="groq-api-key-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={keyDraft}
            onChange={(e) => {
              setKeyDraft(e.target.value)
              setKeyDirty(true)
              setKeyTestState({ busy: false })
            }}
            onBlur={() => {
              if (keyDirty) {
                void handleSaveKey(keyDraft)
              }
            }}
            placeholder="gsk_..."
            className="w-full rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void handlePasteKey()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
            >
              <ClipboardPaste size={12} className="text-[var(--color-accent)]" />
              <span>Paste</span>
            </button>
            <button
              type="button"
              disabled={keyTestState.busy || (!keyDraft.trim() && !savedGroqKey)}
              onClick={() => void handleTestKey()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95 disabled:opacity-45"
            >
              <span>{keyTestState.busy ? 'Testing...' : 'Test'}</span>
            </button>
            {(keyDraft || savedGroqKey) && (
              <button
                type="button"
                onClick={() => void handleRemoveKey()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-danger)] hover:border-[var(--color-danger)] active:scale-95"
              >
                <Trash2 size={12} />
                <span>Remove</span>
              </button>
            )}
          </div>
          {keyTestState.message && (
            <p
              className={`text-[11px] font-semibold flex items-center gap-1 ${
                keyTestState.ok ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'
              }`}
            >
              {keyTestState.ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
              <span>{keyTestState.message}</span>
            </p>
          )}
        </div>
      </div>

      {/* Offline Model Card */}
      <div className="pt-3 border-t border-[var(--color-line)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-[var(--color-ink)] block">
              Offline speech model
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)] block">
              Whisper base.en ·{' '}
              {modelStatus === 'ready'
                ? `Downloaded (${formatMegabytes(modelCachedBytes)})`
                : modelStatus === 'downloading'
                  ? `Downloading (${downloadProgress?.progressPct ?? 0}%)`
                  : `Not downloaded (~${OFFLINE_MODEL_APPROX_MB} MB)`}
            </span>
          </div>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              modelStatus === 'ready'
                ? 'bg-[var(--color-success)]/15 text-[var(--color-success)]'
                : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
            }`}
          >
            {modelStatus === 'ready'
              ? 'Ready'
              : modelStatus === 'downloading'
                ? 'Downloading'
                : 'Missing'}
          </span>
        </div>

        {modelStatus === 'downloading' && (
          <div className="space-y-1">
            <div className="w-full h-2 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-accent)] transition-all"
                style={{ width: `${downloadProgress?.progressPct ?? 0}%` }}
              />
            </div>
            {downloadProgress?.file && (
              <span className="text-[10px] text-[var(--color-ink-soft)] block truncate">
                {downloadProgress.file}
              </span>
            )}
          </div>
        )}

        {modelError && (
          <p role="alert" className="text-[11px] font-semibold text-[var(--color-danger)]">
            {modelError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {modelStatus === 'downloading' ? (
            <button
              type="button"
              onClick={handleCancelDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] active:scale-95"
            >
              <X size={13} />
              <span>Cancel</span>
            </button>
          ) : modelStatus === 'ready' ? (
            <button
              type="button"
              onClick={() => void handleDeleteModel()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-danger)] hover:border-[var(--color-danger)] active:scale-95"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleDownloadModel()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95"
            >
              <Download size={13} />
              <span>{modelCachedBytes > 0 ? 'Resume download' : 'Download'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Diagnostics Button */}
      <div className="pt-3 border-t border-[var(--color-line)]">
        <button
          type="button"
          onClick={() => setDiagnosticsOpen(true)}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-ink)] active:scale-95 transition-all"
        >
          <Stethoscope size={14} className="text-[var(--color-accent)]" />
          <span>Check voice and capture</span>
        </button>
      </div>

      <CaptureDiagnosticsModal
        isOpen={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
      />
    </section>
  )
}
