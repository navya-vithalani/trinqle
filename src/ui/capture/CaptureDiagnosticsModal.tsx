import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Camera,
  CheckCircle2,
  Copy,
  HardDrive,
  Image as ImageIcon,
  Mic,
  RefreshCw,
  Square,
  Stethoscope,
  Video,
  X,
  XCircle,
} from 'lucide-react'
import {
  DEFAULT_VIDEO_MAX_SECONDS,
  getPermissionStates,
  pickPhoto,
  recordVideo,
  runStorageDiagnosticTest,
  stopMediaStream,
  type CapturePermissionsReport,
  type CapturedPhotoResult,
  type RecordedVideoResult,
  type StorageDiagnosticResult,
  type VideoRecordingSession,
} from '../../core/capture'
import { CameraCaptureModal } from './CameraCaptureModal'
import {
  startDeviceSpeechListening,
  startVoiceRecording,
  transcribeWithDeviceVoice,
  type DeviceSpeechSession,
  type RecorderSession,
  type VoiceEngineId,
} from '../../core/voice'
import { useSetting } from '../hooks/useSetting'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface CaptureDiagnosticsModalProps {
  isOpen: boolean
  onClose: () => void
}

interface CheckLine {
  status: 'idle' | 'pass' | 'fail'
  summary: string
  elapsedMs?: number
  sizeBytes?: number
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return 'n/a'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const CaptureDiagnosticsModal: React.FC<CaptureDiagnosticsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [cameraModalOpen, setCameraModalOpen] = useState(false)
  useBackLayer(isOpen && !cameraModalOpen, onClose, { scrollLock: true })

  const [voiceMode] = useSetting('voiceMode')
  const [localProvider] = useSetting('voiceLocalProvider')
  const [perms, setPerms] = useState<CapturePermissionsReport | null>(null)
  const [voiceForceEngine, setVoiceForceEngine] = useState<
    'auto' | 'deepgram' | 'groq' | 'local' | 'device'
  >('auto')
  const [voiceRecording, setVoiceRecording] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceTranscript, setVoiceTranscript] = useState('')
  const [voiceLine, setVoiceLine] = useState<CheckLine>({
    status: 'idle',
    summary: 'Not tested yet.',
  })

  const [cameraPhoto, setCameraPhoto] = useState<CapturedPhotoResult | null>(null)
  const [cameraPhotoUrl, setCameraPhotoUrl] = useState<string | null>(null)
  const [cameraLine, setCameraLine] = useState<CheckLine>({
    status: 'idle',
    summary: 'Not tested yet.',
  })

  const [galleryPhoto, setGalleryPhoto] = useState<CapturedPhotoResult | null>(null)
  const [galleryPhotoUrl, setGalleryPhotoUrl] = useState<string | null>(null)
  const [galleryBusy, setGalleryBusy] = useState(false)
  const [galleryLine, setGalleryLine] = useState<CheckLine>({
    status: 'idle',
    summary: 'Not tested yet.',
  })

  const [videoRecording, setVideoRecording] = useState(false)
  const [videoRemainingSec, setVideoRemainingSec] = useState(DEFAULT_VIDEO_MAX_SECONDS)
  const [videoResult, setVideoResult] = useState<RecordedVideoResult | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoLine, setVideoLine] = useState<CheckLine>({
    status: 'idle',
    summary: 'Not tested yet.',
  })

  const [storageResult, setStorageResult] = useState<StorageDiagnosticResult | null>(null)
  const [storageBusy, setStorageBusy] = useState(false)
  const [storageLine, setStorageLine] = useState<CheckLine>({
    status: 'idle',
    summary: 'Not tested yet.',
  })

  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)

  const voiceSessionRef = useRef<RecorderSession | null>(null)
  const deviceSpeechSessionRef = useRef<DeviceSpeechSession | null>(null)
  const videoSessionRef = useRef<VideoRecordingSession | null>(null)
  const liveVideoPreviewRef = useRef<HTMLVideoElement | null>(null)
  const createdUrlsRef = useRef<Set<string>>(new Set())

  const registerObjectUrl = (blob: Blob, prevUrl: string | null): string => {
    if (prevUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(prevUrl)
      createdUrlsRef.current.delete(prevUrl)
    }
    const nextUrl = URL.createObjectURL(blob)
    createdUrlsRef.current.add(nextUrl)
    return nextUrl
  }

  const cleanupAllMedia = useCallback(() => {
    deviceSpeechSessionRef.current?.cancel()
    deviceSpeechSessionRef.current = null
    voiceSessionRef.current?.cancel()
    voiceSessionRef.current = null
    videoSessionRef.current?.cancel()
    if (videoSessionRef.current?.stream) {
      stopMediaStream(videoSessionRef.current.stream)
    }
    videoSessionRef.current = null
    if (liveVideoPreviewRef.current) {
      liveVideoPreviewRef.current.srcObject = null
    }
    for (const url of createdUrlsRef.current) {
      try {
        URL.revokeObjectURL(url)
      } catch {
        // Ignore URL revoke errors
      }
    }
    createdUrlsRef.current.clear()
  }, [])

  const refreshPermissions = useCallback(async () => {
    const state = await getPermissionStates()
    setPerms(state)
  }, [])

  useEffect(() => {
    if (!isOpen) {
      cleanupAllMedia()
      return
    }
    void refreshPermissions()
    return () => {
      cleanupAllMedia()
    }
  }, [isOpen, refreshPermissions, cleanupAllMedia])

  if (!isOpen) return null

  const handleStartVoiceTest = async () => {
    setVoiceTranscript('')
    const useDeviceSpeech =
      voiceForceEngine === 'device' ||
      (voiceForceEngine === 'auto' && voiceMode === 'offline' && localProvider === 'device')

    if (useDeviceSpeech) {
      const startedAt = Date.now()
      const session = startDeviceSpeechListening({
        preferOffline: true,
        onPartial: (partial) => setVoiceTranscript(partial),
      })
      deviceSpeechSessionRef.current = session
      setVoiceRecording(true)
      setVoiceLine({ status: 'idle', summary: 'Listening via Device Speech... tap Stop when done.' })
      void refreshPermissions()
      try {
        const text = await session.promise
        if (deviceSpeechSessionRef.current !== session) return
        deviceSpeechSessionRef.current = null
        setVoiceRecording(false)
        const elapsedMs = Date.now() - startedAt
        setVoiceTranscript(text)
        setVoiceLine({
          status: text.trim() ? 'pass' : 'fail',
          summary: text.trim()
            ? `Engine: device speech · ${elapsedMs}ms`
            : `No speech detected (${elapsedMs}ms).`,
          elapsedMs,
        })
      } catch (err: unknown) {
        if (deviceSpeechSessionRef.current !== session) return
        deviceSpeechSessionRef.current = null
        setVoiceRecording(false)
        setVoiceLine({
          status: 'fail',
          summary: err instanceof Error ? err.message : 'Device speech failed.',
        })
      }
      return
    }

    try {
      const session = await startVoiceRecording({
        onMaxLimitReached: async (rec) => {
          voiceSessionRef.current = null
          setVoiceRecording(false)
          await finishVoiceTranscription(rec.blob, rec.durationMs)
        },
        onError: (err) => {
          voiceSessionRef.current = null
          setVoiceRecording(false)
          setVoiceLine({ status: 'fail', summary: err.message })
        },
      })
      voiceSessionRef.current = session
      setVoiceRecording(true)
      setVoiceLine({ status: 'idle', summary: 'Recording... tap Stop when ready.' })
    } catch (err: unknown) {
      setVoiceLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Unable to start microphone.',
      })
    } finally {
      void refreshPermissions()
    }
  }

  const finishVoiceTranscription = async (blob: Blob, audioDurationMs: number) => {
    setVoiceBusy(true)
    const startedAt = Date.now()
    const forceEngine: VoiceEngineId | undefined =
      voiceForceEngine === 'auto' || voiceForceEngine === 'device' ? undefined : voiceForceEngine
    try {
      const outcome = await transcribeWithDeviceVoice(blob, {
        forceEngine,
        forceLocalProvider: voiceForceEngine === 'local' ? 'whisper' : undefined,
      })
      const elapsedMs = Date.now() - startedAt
      if (outcome.ok) {
        setVoiceTranscript(outcome.text)
        setVoiceLine({
          status: 'pass',
          summary: `Engine: ${outcome.engine} · audio ${(audioDurationMs / 1000).toFixed(1)}s · ${elapsedMs}ms · ${formatBytes(blob.size)}`,
          elapsedMs,
          sizeBytes: blob.size,
        })
      } else {
        setVoiceLine({
          status: 'fail',
          summary: `${outcome.message} (audio ${(audioDurationMs / 1000).toFixed(1)}s, ${elapsedMs}ms)`,
          elapsedMs,
          sizeBytes: blob.size,
        })
      }
    } catch (err: unknown) {
      setVoiceLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Transcription error.',
      })
    } finally {
      setVoiceBusy(false)
    }
  }

  const handleStopVoiceTest = async () => {
    const activeDevice = deviceSpeechSessionRef.current
    if (activeDevice) {
      setVoiceBusy(true)
      const startedAt = Date.now()
      try {
        const text = await activeDevice.stop()
        deviceSpeechSessionRef.current = null
        setVoiceRecording(false)
        const elapsedMs = Date.now() - startedAt
        setVoiceTranscript(text)
        setVoiceLine({
          status: text.trim() ? 'pass' : 'fail',
          summary: text.trim()
            ? `Engine: device speech · ${elapsedMs}ms`
            : `No speech detected (${elapsedMs}ms).`,
          elapsedMs,
        })
      } catch (err: unknown) {
        deviceSpeechSessionRef.current = null
        setVoiceRecording(false)
        setVoiceLine({
          status: 'fail',
          summary: err instanceof Error ? err.message : 'Device speech failed.',
        })
      } finally {
        setVoiceBusy(false)
      }
      return
    }

    const active = voiceSessionRef.current
    if (!active) return
    voiceSessionRef.current = null
    setVoiceRecording(false)
    try {
      const rec = await active.stop()
      await finishVoiceTranscription(rec.blob, rec.durationMs)
    } catch (err: unknown) {
      setVoiceLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Failed to stop voice recording.',
      })
    }
  }

  const handleCameraPhotoCaptured = (res: CapturedPhotoResult) => {
    const nextUrl = registerObjectUrl(res.blob, cameraPhotoUrl)
    setCameraPhoto(res)
    setCameraPhotoUrl(nextUrl)
    setCameraLine({
      status: 'pass',
      summary: `${res.width}x${res.height} · raw ${formatBytes(res.rawBytes)} -> ${formatBytes(res.compressedBytes)} · ${res.elapsedMs}ms`,
      elapsedMs: res.elapsedMs,
      sizeBytes: res.compressedBytes,
    })
    void refreshPermissions()
  }

  const handleCameraDiscardCapture = (kind: 'photo' | 'video') => {
    if (kind === 'photo') {
      if (cameraPhotoUrl) {
        try {
          URL.revokeObjectURL(cameraPhotoUrl)
        } catch {
          // Ignore URL cleanup errors
        }
        createdUrlsRef.current.delete(cameraPhotoUrl)
      }
      setCameraPhoto(null)
      setCameraPhotoUrl(null)
      setCameraLine({
        status: 'idle',
        summary: 'Test capture discarded (not saved).',
      })
    } else {
      if (videoUrl) {
        try {
          URL.revokeObjectURL(videoUrl)
        } catch {
          // Ignore URL cleanup errors
        }
        createdUrlsRef.current.delete(videoUrl)
      }
      setVideoResult(null)
      setVideoUrl(null)
      setVideoLine({
        status: 'idle',
        summary: 'Test capture discarded (not saved).',
      })
    }
  }

  const handleGalleryPhotoTest = async () => {
    setGalleryBusy(true)
    try {
      const res = await pickPhoto()
      const nextUrl = registerObjectUrl(res.blob, galleryPhotoUrl)
      setGalleryPhoto(res)
      setGalleryPhotoUrl(nextUrl)
      setGalleryLine({
        status: 'pass',
        summary: `${res.width}x${res.height} · raw ${formatBytes(res.rawBytes)} -> ${formatBytes(res.compressedBytes)} · ${res.elapsedMs}ms`,
        elapsedMs: res.elapsedMs,
        sizeBytes: res.compressedBytes,
      })
    } catch (err: unknown) {
      setGalleryLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Gallery photo selection failed.',
      })
    } finally {
      setGalleryBusy(false)
    }
  }

  const finishVideoResult = (res: RecordedVideoResult) => {
    if (liveVideoPreviewRef.current) {
      liveVideoPreviewRef.current.srcObject = null
    }
    const nextUrl = registerObjectUrl(res.blob, videoUrl)
    setVideoResult(res)
    setVideoUrl(nextUrl)
    setVideoLine({
      status: 'pass',
      summary: `${(res.durationMs / 1000).toFixed(1)}s (${res.mimeType}) · ${formatBytes(res.sizeBytes)} · ${res.elapsedMs}ms`,
      elapsedMs: res.elapsedMs,
      sizeBytes: res.sizeBytes,
    })
  }

  const handleStartVideoTest = async () => {
    setVideoRemainingSec(DEFAULT_VIDEO_MAX_SECONDS)
    try {
      const session = await recordVideo({
        maxSeconds: DEFAULT_VIDEO_MAX_SECONDS,
        onTick: (remaining) => setVideoRemainingSec(remaining),
        onAutoStop: (res) => {
          videoSessionRef.current = null
          setVideoRecording(false)
          finishVideoResult(res)
        },
        onError: (err) => {
          videoSessionRef.current = null
          setVideoRecording(false)
          setVideoLine({ status: 'fail', summary: err.message })
        },
      })
      videoSessionRef.current = session
      setVideoRecording(true)
      setVideoLine({
        status: 'idle',
        summary: `Recording video (${DEFAULT_VIDEO_MAX_SECONDS}s max)...`,
      })
      if (liveVideoPreviewRef.current) {
        liveVideoPreviewRef.current.srcObject = session.stream
        void liveVideoPreviewRef.current.play().catch(() => {})
      }
    } catch (err: unknown) {
      setVideoLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Video recording failed to start.',
      })
    } finally {
      void refreshPermissions()
    }
  }

  const handleStopVideoTest = async () => {
    const active = videoSessionRef.current
    if (!active) return
    videoSessionRef.current = null
    setVideoRecording(false)
    try {
      const res = await active.stop()
      finishVideoResult(res)
    } catch (err: unknown) {
      setVideoLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Failed to stop video recording.',
      })
    }
  }

  const handleStorageTest = async () => {
    setStorageBusy(true)
    try {
      const res = await runStorageDiagnosticTest()
      setStorageResult(res)
      const ok = !res.nativeFilesystemTested || res.nativeWriteReadDeleteOk === true
      setStorageLine({
        status: ok ? 'pass' : 'fail',
        summary: `${res.nativeDetail} Used ${formatBytes(res.usageBytes)} of ${formatBytes(res.quotaBytes)} (${res.elapsedMs}ms).`,
        elapsedMs: res.elapsedMs,
      })
    } catch (err: unknown) {
      setStorageLine({
        status: 'fail',
        summary: err instanceof Error ? err.message : 'Storage test failed.',
      })
    } finally {
      setStorageBusy(false)
    }
  }

  const handleCopyReport = async () => {
    const reportLines = [
      'Trinqle Voice & Capture Diagnostics',
      `Timestamp: ${new Date().toISOString()}`,
      `Permissions: mic=${perms?.microphone ?? 'unknown'}, camera=${perms?.camera ?? 'unknown'}, network=${perms?.online ? 'online' : 'offline'}`,
      `Voice (${voiceForceEngine}): [${voiceLine.status.toUpperCase()}] ${voiceLine.summary}${voiceTranscript ? ` | text="${voiceTranscript}"` : ''}`,
      `Photo (Camera): [${cameraLine.status.toUpperCase()}] ${cameraLine.summary}`,
      `Photo (Gallery): [${galleryLine.status.toUpperCase()}] ${galleryLine.summary}`,
      `Video: [${videoLine.status.toUpperCase()}] ${videoLine.summary}`,
      `Storage: [${storageLine.status.toUpperCase()}] ${storageLine.summary}`,
    ].join('\n')

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportLines)
        setCopyFeedback('Report copied')
      } else {
        setCopyFeedback('Clipboard unavailable')
      }
    } catch {
      setCopyFeedback('Could not copy report')
    }
    window.setTimeout(() => setCopyFeedback(null), 2400)
  }

  const renderStatusLine = (line: CheckLine) => (
    <div className="flex items-start gap-1.5 text-[11px] leading-snug">
      {line.status === 'pass' ? (
        <CheckCircle2 size={13} className="text-[var(--color-success)] shrink-0 mt-0.5" />
      ) : line.status === 'fail' ? (
        <XCircle size={13} className="text-[var(--color-danger)] shrink-0 mt-0.5" />
      ) : null}
      <span
        className={
          line.status === 'fail'
            ? 'text-[var(--color-danger)] font-medium'
            : line.status === 'pass'
              ? 'text-[var(--color-ink)] font-medium'
              : 'text-[var(--color-ink-soft)]'
        }
      >
        {line.summary}
      </span>
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Check voice and capture"
    >
      <div className="w-full max-w-[440px] max-h-[90vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden">
        <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Stethoscope size={16} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-extrabold text-[var(--color-ink)]">
              Check voice and capture
            </h2>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close', { subject: 'Check voice and capture' })}
            className="p-1.5 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs">
          <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
            Run quick hardware checks on this device. Nothing recorded or captured here is stored.
          </p>

          {/* Permissions & Network */}
          <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--color-ink)]">Permissions &amp; network</span>
              <button
                type="button"
                onClick={() => void refreshPermissions()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-accent)]"
              >
                <RefreshCw size={11} />
                <span>Refresh</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[11px] text-[var(--color-ink-soft)]">
              <span>Mic: {perms?.microphone ?? '...'}</span>
              <span>Cam: {perms?.camera ?? '...'}</span>
              <span>Net: {perms ? (perms.online ? 'Online' : 'Offline') : '...'}</span>
            </div>
          </div>

          {/* Voice Test */}
          <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60 space-y-2">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
                <Mic size={14} className="text-[var(--color-accent)]" />
                <span>Voice dictation</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {([
                  { id: 'auto', label: 'Auto' },
                  { id: 'deepgram', label: 'Deepgram' },
                  { id: 'groq', label: 'Groq' },
                  { id: 'device', label: 'Device Speech' },
                  { id: 'local', label: 'Whisper' },
                ] as const).map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => setVoiceForceEngine(eng.id)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      voiceForceEngine === eng.id
                        ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
                    }`}
                  >
                    {eng.label}
                  </button>
                ))}
              </div>
            </div>
            {renderStatusLine(voiceLine)}
            {voiceTranscript && (
              <p className="p-2 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] text-[var(--color-ink)]">
                {voiceTranscript}
              </p>
            )}
            <div className="flex gap-2">
              {voiceRecording ? (
                <button
                  type="button"
                  onClick={() => void handleStopVoiceTest()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
                >
                  <Square size={10} fill="currentColor" />
                  <span>Stop &amp; transcribe</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={voiceBusy}
                  onClick={() => void handleStartVoiceTest()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold disabled:opacity-50"
                >
                  <Mic size={12} />
                  <span>{voiceBusy ? 'Transcribing...' : 'Record voice test'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Photo Camera & Gallery */}
          <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60 space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
              <Camera size={14} className="text-[var(--color-accent)]" />
              <span>Photos (1600px transient compression)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCameraModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)]"
              >
                <Camera size={12} className="text-[var(--color-accent)]" />
                <span>Open camera screen</span>
              </button>
              <button
                type="button"
                disabled={galleryBusy}
                onClick={() => void handleGalleryPhotoTest()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] disabled:opacity-50"
              >
                <ImageIcon size={12} className="text-[var(--color-accent)]" />
                <span>{galleryBusy ? 'Picking...' : 'Test gallery photo'}</span>
              </button>
            </div>
            {renderStatusLine(cameraLine)}
            {cameraPhotoUrl && cameraPhoto && (
              <img
                src={cameraPhotoUrl}
                alt="Camera diagnostic preview"
                className="w-full max-h-40 object-contain rounded border border-[var(--color-line)] bg-[var(--color-surface)]"
              />
            )}
            {renderStatusLine(galleryLine)}
            {galleryPhotoUrl && galleryPhoto && (
              <img
                src={galleryPhotoUrl}
                alt="Gallery diagnostic preview"
                className="w-full max-h-40 object-contain rounded border border-[var(--color-line)] bg-[var(--color-surface)]"
              />
            )}
          </div>

          {/* Video Test */}
          <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
                <Video size={14} className="text-[var(--color-accent)]" />
                <span>Video (20s limit)</span>
              </div>
              {videoRecording && (
                <span className="text-[11px] font-extrabold text-[var(--color-danger)] tabular-nums">
                  {videoRemainingSec}s left
                </span>
              )}
            </div>
            {renderStatusLine(videoLine)}
            {videoRecording && (
              <video
                ref={liveVideoPreviewRef}
                muted
                playsInline
                className="w-full max-h-40 rounded border border-[var(--color-line)] bg-black"
              />
            )}
            {!videoRecording && videoUrl && videoResult && (
              <video
                src={videoUrl}
                controls
                playsInline
                className="w-full max-h-44 rounded border border-[var(--color-line)] bg-black"
              />
            )}
            <div>
              {videoRecording ? (
                <button
                  type="button"
                  onClick={() => void handleStopVideoTest()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
                >
                  <Square size={10} fill="currentColor" />
                  <span>Stop video</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartVideoTest()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)]"
                >
                  <Video size={12} className="text-[var(--color-accent)]" />
                  <span>Record video test</span>
                </button>
              )}
            </div>
          </div>

          {/* Storage Test */}
          <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
              <HardDrive size={14} className="text-[var(--color-accent)]" />
              <span>File &amp; browser storage</span>
            </div>
            {renderStatusLine(storageLine)}
            {storageResult && (
              <p className="text-[10px] text-[var(--color-ink-soft)]">
                Persistent storage: {storageResult.persisted === null ? 'unknown' : storageResult.persisted ? 'granted' : 'not granted'}
              </p>
            )}
            <button
              type="button"
              disabled={storageBusy}
              onClick={() => void handleStorageTest()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] disabled:opacity-50"
            >
              <HardDrive size={12} className="text-[var(--color-accent)]" />
              <span>{storageBusy ? 'Checking...' : 'Run storage test'}</span>
            </button>
          </div>
        </div>

        <footer className="px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
          >
            <Copy size={13} className="text-[var(--color-accent)]" />
            <span>{copyFeedback ?? 'Copy report'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95"
          >
            Done
          </button>
        </footer>
      </div>

      <CameraCaptureModal
        isOpen={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onPhotoCaptured={handleCameraPhotoCaptured}
        onVideoCaptured={finishVideoResult}
        onDiscardCapture={handleCameraDiscardCapture}
      />
    </div>
  )
}
