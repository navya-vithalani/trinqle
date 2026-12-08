import React, { useEffect, useState } from 'react'
import { Mic, Stethoscope } from 'lucide-react'
import { useSetting } from '../hooks/useSetting'
import { isDeviceSpeechAvailable } from '../../core/voice'
import { triggerHapticTick } from '../../core/settings'
import { CaptureDiagnosticsModal } from '../capture/CaptureDiagnosticsModal'

interface VoiceCaptureSettingsCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const VoiceCaptureSettingsCard: React.FC<VoiceCaptureSettingsCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [voiceMode, setVoiceMode] = useSetting('voiceMode')
  const [haptics] = useSetting('haptics')

  const [deviceSpeechStatus, setDeviceSpeechStatus] = useState<{
    available: boolean
    mode: 'android' | 'web' | 'unsupported'
    onDevice?: boolean
  } | null>(null)

  useEffect(() => {
    void isDeviceSpeechAvailable()
      .then(setDeviceSpeechStatus)
      .catch(() => {})
  }, [])

  const isEnabled = voiceMode === 'on'

  const toggleVoice = async () => {
    const next = isEnabled ? 'off' : 'on'
    triggerHapticTick(haptics)
    await setVoiceMode(next)
    onSettingsChanged?.()
    showToast(next === 'on' ? 'Device speech dictation enabled' : 'Voice dictation turned off')
  }

  return (
    <section
      id="voice-capture-settings"
      aria-label="Voice and capture settings"
      className="sticker-card p-4 space-y-3.5"
    >
      <div className="flex items-center space-x-2 pb-1 border-b border-[var(--color-line)]">
        <Mic size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Voice and capture</h2>
      </div>

      {/* Android / Browser Device Speech Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Device speech dictation
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)] block leading-relaxed">
            Uses Android&apos;s built-in speech recognizer directly with zero extra model downloads or cloud accounts.
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isEnabled}
          aria-label="Device speech dictation"
          onClick={() => void toggleVoice()}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
            isEnabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
              isEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="p-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-[11px] font-bold text-[var(--color-ink)] block">
            Recognizer status
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)] block">
            {deviceSpeechStatus === null
              ? 'Checking device speech...'
              : deviceSpeechStatus.mode === 'android'
                ? deviceSpeechStatus.onDevice
                  ? 'Android on-device speech ready (works offline)'
                  : 'Android speech recognizer ready'
                : deviceSpeechStatus.mode === 'web'
                  ? 'Browser speech recognition available (Android app uses offline recognizer)'
                  : 'Unavailable in this browser (supported in Android app)'}
          </span>
        </div>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
            deviceSpeechStatus?.available
              ? 'bg-[var(--color-success)]/15 text-[var(--color-success)]'
              : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
          }`}
        >
          {deviceSpeechStatus?.available ? 'Ready' : 'Android'}
        </span>
      </div>

      {/* Diagnostics Button */}
      <div className="pt-2 border-t border-[var(--color-line)]">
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
