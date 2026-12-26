import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Camera,
  Check,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react'
import {
  CAMERA_SCREEN_VIDEO_MAX_SECONDS,
  captureFrameFromVideo,
  openCameraStream,
  pickGalleryMedia,
  pickPhoto,
  recordStreamVideo,
  stopMediaStream,
  type CapturedPhotoResult,
  type GalleryPickResult,
  type RecordedVideoResult,
  type VideoRecordingSession,
} from '../../core/capture'
import type { MediaAllows } from '../../data/types'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'

const LONG_PRESS_MS = 360

export interface CameraCaptureModalProps {
  isOpen: boolean
  onClose: () => void
  initialFacingMode?: 'environment' | 'user'
  maxVideoSeconds?: number
  allows?: MediaAllows
  openStreamImpl?: (opts: { facingMode?: 'environment' | 'user'; audio?: boolean }) => Promise<MediaStream>
  captureFrameImpl?: (videoEl: HTMLVideoElement, startedAtMs?: number) => Promise<CapturedPhotoResult>
  startVideoImpl?: typeof recordStreamVideo
  pickPhotoImpl?: typeof pickPhoto
  pickGalleryMediaImpl?: typeof pickGalleryMedia
  onPhotoCaptured?: (res: CapturedPhotoResult) => void
  onVideoCaptured?: (res: RecordedVideoResult) => void
  onConfirmMedia?: (item: GalleryPickResult) => Promise<void> | void
  onDiscardCapture?: (kind: 'photo' | 'video') => void
}

type CapturedPreview =
  | { kind: 'photo'; url: string; result: CapturedPhotoResult }
  | { kind: 'video'; url: string; result: RecordedVideoResult }

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onClose,
  initialFacingMode = 'environment',
  maxVideoSeconds = CAMERA_SCREEN_VIDEO_MAX_SECONDS,
  allows = 'both',
  openStreamImpl = openCameraStream,
  captureFrameImpl = captureFrameFromVideo,
  startVideoImpl = recordStreamVideo,
  pickPhotoImpl = pickPhoto,
  pickGalleryMediaImpl = pickGalleryMedia,
  onPhotoCaptured,
  onVideoCaptured,
  onConfirmMedia,
  onDiscardCapture,
}) => {
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(initialFacingMode)
  const [streamReady, setStreamReady] = useState(false)
  const [streamError, setStreamError] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [remainingSec, setRemainingSec] = useState(maxVideoSeconds)
  const [busy, setBusy] = useState(false)
  const [micMutedFallback, setMicMutedFallback] = useState(false)
  const [preview, setPreview] = useState<CapturedPreview | null>(null)
  const reducedMotion = usePrefersReducedMotion()

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioStreamRef = useRef<MediaStream | null>(null)
  const compositeCleanupRef = useRef<(() => void) | null>(null)
  const recordingRef = useRef(false)
  const facingModeRef = useRef<'environment' | 'user'>(initialFacingMode)
  const videoSessionRef = useRef<VideoRecordingSession | null>(null)
  const previewUrlRef = useRef<string | null>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const pressActiveRef = useRef(false)
  const longPressTriggeredRef = useRef(false)
  const lastPointerHandledAtRef = useRef(0)
  const lastTapAtRef = useRef(0)
  const lastFlipAtRef = useRef(0)

  facingModeRef.current = facingMode
  recordingRef.current = recording

  const cleanupComposite = useCallback(() => {
    compositeCleanupRef.current?.()
    compositeCleanupRef.current = null
    if (audioStreamRef.current) {
      stopMediaStream(audioStreamRef.current)
      audioStreamRef.current = null
    }
  }, [])

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      try {
        URL.revokeObjectURL(previewUrlRef.current)
      } catch {
        // Ignore URL cleanup errors
      }
      previewUrlRef.current = null
    }
  }, [])

  const stopLiveHardware = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    videoSessionRef.current?.cancel()
    videoSessionRef.current = null
    recordingRef.current = false
    cleanupComposite()
    if (streamRef.current) {
      stopMediaStream(streamRef.current)
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setStreamReady(false)
    setRecording(false)
  }, [cleanupComposite])

  const handleClose = useCallback(() => {
    stopLiveHardware()
    revokePreviewUrl()
    setPreview(null)
    setStreamError(null)
    onClose()
  }, [stopLiveHardware, revokePreviewUrl, onClose])

  useBackLayer(isOpen, handleClose, { scrollLock: true })

  // Start / switch live viewfinder stream; preserves active canvas-composited recording when flipping camera
  useEffect(() => {
    if (!isOpen || preview !== null) {
      stopLiveHardware()
      return
    }

    let cancelled = false
    const isMidRecordingSwap = recordingRef.current && Boolean(videoSessionRef.current)
    if (!isMidRecordingSwap) {
      setStreamReady(false)
    }
    setStreamError(null)

    const bootStream = async () => {
      try {
        const previousStream = streamRef.current
        if (isMidRecordingSwap && previousStream) {
          // Stop only the previous camera video track BEFORE requesting the opposite lens
          // so Android Camera2 HAL releases hardware access cleanly while audio keeps recording.
          const prevVideoTracks =
            typeof previousStream.getVideoTracks === 'function'
              ? previousStream.getVideoTracks()
              : previousStream.getTracks()
          for (const vt of prevVideoTracks) {
            try {
              vt.stop()
            } catch {
              // Ignore track stop errors
            }
          }
          if (!audioStreamRef.current) {
            const prevAudioTracks =
              typeof previousStream.getAudioTracks === 'function'
                ? previousStream.getAudioTracks()
                : []
            if (prevAudioTracks.length > 0) {
              audioStreamRef.current = previousStream
            }
          }
        }

        let stream: MediaStream
        if (isMidRecordingSwap) {
          stream = await openStreamImpl({ facingMode, audio: false })
        } else {
          try {
            stream = await openStreamImpl({ facingMode, audio: true })
            if (!cancelled) setMicMutedFallback(false)
          } catch {
            stream = await openStreamImpl({ facingMode, audio: false })
            if (!cancelled) setMicMutedFallback(true)
          }
        }
        if (cancelled) {
          stopMediaStream(stream)
          return
        }
        streamRef.current = stream
        if (!isMidRecordingSwap && previousStream && previousStream !== audioStreamRef.current) {
          stopMediaStream(previousStream)
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await Promise.resolve(videoRef.current.play()).catch(() => {})
        }
        setStreamReady(true)
      } catch (err: unknown) {
        if (!cancelled) {
          setStreamError(
            err instanceof Error ? err.message : 'Unable to access device camera.'
          )
        }
      }
    }

    void bootStream()
    return () => {
      cancelled = true
      if (!recordingRef.current) {
        stopLiveHardware()
      }
    }
  }, [isOpen, preview, facingMode, openStreamImpl, stopLiveHardware])

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      stopLiveHardware()
      revokePreviewUrl()
    }
  }, [stopLiveHardware, revokePreviewUrl])

  if (!isOpen) return null

  const toggleFacingMode = () => {
    if (busy || preview !== null || !streamReady) return
    const now = Date.now()
    if (now - lastFlipAtRef.current < 160) return
    lastFlipAtRef.current = now
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
  }

  const handleViewfinderTouchEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return
    const now = Date.now()
    if (now - lastTapAtRef.current < 320) {
      lastTapAtRef.current = 0
      toggleFacingMode()
    } else {
      lastTapAtRef.current = now
    }
  }

  const showCapturedPhoto = (res: CapturedPhotoResult) => {
    stopLiveHardware()
    revokePreviewUrl()
    const url = URL.createObjectURL(res.blob)
    previewUrlRef.current = url
    setPreview({ kind: 'photo', url, result: res })
    onPhotoCaptured?.(res)
  }

  const showCapturedVideo = (res: RecordedVideoResult) => {
    stopLiveHardware()
    revokePreviewUrl()
    const url = URL.createObjectURL(res.blob)
    previewUrlRef.current = url
    setPreview({ kind: 'video', url, result: res })
    onVideoCaptured?.(res)
  }

  const capturePhotoNow = async () => {
    if (busy || !videoRef.current || !streamRef.current) return
    setBusy(true)
    try {
      const startedAt = Date.now()
      const res = await captureFrameImpl(videoRef.current, startedAt)
      showCapturedPhoto(res)
    } catch (err: unknown) {
      setStreamError(err instanceof Error ? err.message : 'Photo capture failed.')
    } finally {
      setBusy(false)
    }
  }

  const createCompositedStreamIfSupported = (
    videoEl: HTMLVideoElement | null,
    rawStream: MediaStream
  ): { stream: MediaStream; cleanup: () => void } | null => {
    if (!videoEl || typeof document === 'undefined' || typeof MediaStream === 'undefined') {
      return null
    }
    const canvas = document.createElement('canvas')
    const captureFn = (canvas as unknown as { captureStream?: (fps?: number) => MediaStream })
      .captureStream
    if (typeof captureFn !== 'function') return null

    const srcW = videoEl.videoWidth || 720
    const srcH = videoEl.videoHeight || 960
    const scale = Math.min(1, 960 / Math.max(srcW, srcH))
    canvas.width = Math.max(360, Math.round(srcW * scale))
    canvas.height = Math.max(480, Math.round(srcH * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    let rafId = 0
    let active = true
    const drawFrame = () => {
      if (!active) return
      if (videoEl.readyState >= 2) {
        const vw = videoEl.videoWidth || canvas.width
        const vh = videoEl.videoHeight || canvas.height
        const cw = canvas.width
        const ch = canvas.height
        const ratio = Math.max(cw / vw, ch / vh)
        const dw = vw * ratio
        const dh = vh * ratio
        const dx = (cw - dw) / 2
        const dy = (ch - dh) / 2
        ctx.save()
        if (facingModeRef.current === 'user') {
          ctx.translate(cw, 0)
          ctx.scale(-1, 1)
        }
        ctx.drawImage(videoEl, dx, dy, dw, dh)
        ctx.restore()
      }
      rafId = window.requestAnimationFrame(drawFrame)
    }
    rafId = window.requestAnimationFrame(drawFrame)

    const canvasStream = captureFn.call(canvas, 30)
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()]
    for (const at of rawStream.getAudioTracks()) {
      tracks.push(at)
    }
    const combined = new MediaStream(tracks)
    return {
      stream: combined,
      cleanup: () => {
        active = false
        window.cancelAnimationFrame(rafId)
        for (const vt of canvasStream.getVideoTracks()) {
          try {
            vt.stop()
          } catch {
            // Ignore track stop
          }
        }
      },
    }
  }

  const startLongPressVideo = () => {
    if (busy || !streamRef.current || recording) return
    try {
      setRemainingSec(maxVideoSeconds)
      const composited = createCompositedStreamIfSupported(videoRef.current, streamRef.current)
      if (composited) {
        audioStreamRef.current = streamRef.current
        compositeCleanupRef.current = composited.cleanup
      }
      const targetStream = composited ? composited.stream : streamRef.current
      recordingRef.current = true
      const session = startVideoImpl(targetStream, {
        maxSeconds: maxVideoSeconds,
        stopStreamOnFinish: false,
        onTick: (sec) => setRemainingSec(sec),
        onAutoStop: (res) => {
          videoSessionRef.current = null
          recordingRef.current = false
          cleanupComposite()
          setRecording(false)
          showCapturedVideo(res)
        },
        onError: (err) => {
          videoSessionRef.current = null
          recordingRef.current = false
          cleanupComposite()
          setRecording(false)
          setStreamError(err.message)
        },
      })
      videoSessionRef.current = session
      setRecording(true)
    } catch (err: unknown) {
      recordingRef.current = false
      cleanupComposite()
      setStreamError(err instanceof Error ? err.message : 'Video recording failed to start.')
    }
  }

  const stopLongPressVideo = async () => {
    const active = videoSessionRef.current
    if (!active) return
    videoSessionRef.current = null
    recordingRef.current = false
    setRecording(false)
    setBusy(true)
    try {
      const res = await active.stop()
      cleanupComposite()
      showCapturedVideo(res)
    } catch (err: unknown) {
      cleanupComposite()
      setStreamError(err instanceof Error ? err.message : 'Failed to stop video recording.')
    } finally {
      setBusy(false)
    }
  }

  const allowPhoto = allows === 'photo' || allows === 'both'
  const allowVideo = allows === 'video' || allows === 'both'

  const handleShutterPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (!streamReady || busy || preview !== null) return
    if (!allowPhoto && allowVideo) {
      if (recording) {
        void stopLongPressVideo()
      } else {
        longPressTriggeredRef.current = true
        startLongPressVideo()
      }
      return
    }
    pressActiveRef.current = true
    longPressTriggeredRef.current = false
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
    }
    if (allowVideo) {
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null
        if (!pressActiveRef.current) return
        longPressTriggeredRef.current = true
        startLongPressVideo()
      }, LONG_PRESS_MS)
    }
  }

  const handleShutterPointerUp = () => {
    if (!allowPhoto && allowVideo) {
      lastPointerHandledAtRef.current = Date.now()
      return
    }
    if (!pressActiveRef.current) return
    pressActiveRef.current = false
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    lastPointerHandledAtRef.current = Date.now()
    if (longPressTriggeredRef.current || videoSessionRef.current) {
      longPressTriggeredRef.current = false
      void stopLongPressVideo()
    } else if (allowPhoto) {
      void capturePhotoNow()
    }
  }

  const handleShutterPointerCancel = () => {
    pressActiveRef.current = false
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    if (longPressTriggeredRef.current || videoSessionRef.current) {
      longPressTriggeredRef.current = false
      void stopLongPressVideo()
    }
  }

  const handleShutterClickFallback = () => {
    // Handles keyboard activation (Enter/Space) and synthetic click() in tests without double-firing after pointerUp.
    if (Date.now() - lastPointerHandledAtRef.current < 400) return
    if (!streamReady || busy || preview !== null) return
    if (!allowPhoto && allowVideo) {
      if (recording) void stopLongPressVideo()
      else {
        longPressTriggeredRef.current = true
        startLongPressVideo()
      }
      return
    }
    if (!recording && allowPhoto) void capturePhotoNow()
  }

  const handlePickPhotoFallback = async () => {
    setBusy(true)
    setStreamError(null)
    try {
      if (onConfirmMedia) {
        const picked = await pickGalleryMediaImpl({ allows, maxVideoSeconds })
        if (picked.kind === 'photo') showCapturedPhoto(picked.result)
        else showCapturedVideo(picked.result)
      } else {
        const res = await pickPhotoImpl({ capture: facingMode })
        showCapturedPhoto(res)
      }
    } catch (err: unknown) {
      setStreamError(err instanceof Error ? err.message : 'Unable to select media.')
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmPreview = async () => {
    if (!preview || !onConfirmMedia || busy) return
    setBusy(true)
    try {
      const payload: GalleryPickResult =
        preview.kind === 'photo'
          ? { kind: 'photo', result: preview.result }
          : { kind: 'video', result: preview.result }
      await onConfirmMedia(payload)
      revokePreviewUrl()
      setPreview(null)
      onClose()
    } catch (err: unknown) {
      setStreamError(err instanceof Error ? err.message : 'Failed to save capture.')
    } finally {
      setBusy(false)
    }
  }

  const handleRetakePreview = () => {
    const kind = preview?.kind ?? 'photo'
    revokePreviewUrl()
    setPreview(null)
    onDiscardCapture?.(kind)
  }

  const handleDiscardTestCapture = () => {
    const kind = preview?.kind ?? 'photo'
    revokePreviewUrl()
    setPreview(null)
    onDiscardCapture?.(kind)
    handleClose()
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-3 bg-black/75 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Camera screen"
        className="w-full max-w-[440px] max-h-[92dvh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Camera size={16} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-extrabold text-[var(--color-ink)]">
              {preview
                ? preview.kind === 'photo'
                  ? 'Captured photo'
                  : 'Captured video'
                : facingMode === 'user'
                  ? 'Selfie camera'
                  : 'Camera'}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {!preview && (
              <button
                type="button"
                data-icon-id="camera_flip"
                disabled={busy || !streamReady}
                onClick={toggleFacingMode}
                aria-label={getIconAriaLabel('camera_flip')}
                className="min-w-[40px] min-h-[40px] p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-accent)] disabled:opacity-50 inline-flex items-center justify-center"
              >
                <RefreshCw size={15} />
              </button>
            )}
            <button
              type="button"
              data-icon-id="modal_close"
              onClick={handleClose}
              aria-label={getIconAriaLabel('modal_close', { subject: 'Camera screen' })}
              className="min-w-[40px] min-h-[40px] p-2 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)] inline-flex items-center justify-center"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {!preview ? (
          <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between overflow-y-auto">
            <div
              onDoubleClick={toggleFacingMode}
              onPointerUp={handleViewfinderTouchEnd}
              className="relative w-full aspect-[3/4] max-h-[55vh] rounded-[var(--radius-m)] border border-[var(--color-line)] bg-black overflow-hidden flex items-center justify-center select-none"
            >
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : undefined }}
                className="w-full h-full object-cover"
              />

              <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--color-surface)]/85 border border-[var(--color-line)] text-[10px] font-bold text-[var(--color-ink)]">
                {facingMode === 'user' ? 'Selfie mode' : 'Back camera'}
              </div>

              {recording && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-danger,white)] text-xs font-extrabold tabular-nums"
                >
                  <Video size={12} />
                  <span className={reducedMotion ? '' : 'animate-pulse'}>
                    REC {remainingSec}s
                  </span>
                </div>
              )}

              {!streamReady && !streamError && (
                <p className="px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-surface)]/90 border border-[var(--color-line)] text-center text-xs font-semibold text-[var(--color-ink)]">
                  Opening camera preview...
                </p>
              )}

              {streamError && (
                <div className="absolute inset-0 p-4 bg-[var(--color-surface)]/95 flex flex-col items-center justify-center text-center gap-3">
                  <p className="text-xs font-semibold text-[var(--color-danger)]">
                    {streamError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handlePickPhotoFallback()}
                    disabled={busy}
                    className="min-h-[48px] px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Upload size={14} />
                    <span>Open system camera / picker</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center gap-2 pb-1">
              {micMutedFallback && allowVideo && (
                <p
                  role="status"
                  className="w-full px-3 py-1 rounded-[var(--radius-pill)] border border-[var(--color-warn)]/45 bg-[var(--color-warn)]/12 text-[11px] font-semibold text-[var(--color-ink)] text-center"
                >
                  Microphone unavailable — video will record without audio.
                </p>
              )}
              <p className="text-[11px] text-[var(--color-ink-soft)] text-center">
                {recording
                  ? `Recording video (${remainingSec}s left of ${maxVideoSeconds}s)${allowPhoto ? ' — release to finish' : ''}`
                  : allowPhoto && allowVideo
                    ? `Tap to take photo · Hold up to ${maxVideoSeconds}s for video · Double-click for selfie`
                    : allowPhoto
                      ? 'Tap to take photo · Double-click for selfie'
                      : `Tap to record video (max ${maxVideoSeconds}s)`}
              </p>

              <div className="w-full flex items-center justify-center gap-4">
                {onConfirmMedia && (
                  <button
                    type="button"
                    disabled={busy || recording}
                    onClick={() => void handlePickPhotoFallback()}
                    className="min-h-[44px] px-3.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <ImageIcon size={14} className="text-[var(--color-accent)]" />
                    <span>Gallery</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!streamReady || busy}
                  onPointerDown={handleShutterPointerDown}
                  onPointerUp={handleShutterPointerUp}
                  onPointerCancel={handleShutterPointerCancel}
                  onClick={handleShutterClickFallback}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-label={
                    recording
                      ? `Recording video, ${remainingSec} seconds remaining`
                      : 'Capture photo or hold for video'
                  }
                  className={`w-[68px] h-[68px] rounded-full border-4 flex items-center justify-center transition-transform select-none touch-none disabled:opacity-40 ${
                    recording
                      ? 'border-[var(--color-danger)] bg-[var(--color-danger)]/20 scale-105'
                      : 'border-[var(--color-accent)] bg-[var(--color-bg)] active:scale-95'
                  }`}
                >
                  <span
                    className={`block transition-all ${
                      recording
                        ? 'w-7 h-7 rounded-[var(--radius-s)] bg-[var(--color-danger)]'
                        : 'w-12 h-12 rounded-full bg-[var(--color-accent)]'
                    }`}
                  />
                </button>

                {onConfirmMedia && <div className="w-[82px]" aria-hidden="true" />}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3 overflow-y-auto">
            <p className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              {preview.kind === 'photo'
                ? `${preview.result.width}x${preview.result.height} · ${formatBytes(preview.result.rawBytes)} -> ${formatBytes(preview.result.compressedBytes)} · ${preview.result.elapsedMs}ms${onConfirmMedia ? '' : ' (not saved)'}`
                : `${(preview.result.durationMs / 1000).toFixed(1)}s (${preview.result.mimeType}) · ${formatBytes(preview.result.sizeBytes)}${onConfirmMedia ? '' : ' (not saved)'}`}
            </p>

            {preview.kind === 'photo' ? (
              <img
                src={preview.url}
                alt="Captured test preview"
                className="w-full max-h-[55vh] object-contain rounded-[var(--radius-m)] border border-[var(--color-line)] bg-black"
              />
            ) : (
              <video
                src={preview.url}
                controls
                playsInline
                className="w-full max-h-[55vh] rounded-[var(--radius-m)] border border-[var(--color-line)] bg-black"
              />
            )}

            {onConfirmMedia ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRetakePreview}
                  className="min-h-[48px] px-4 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink-soft)] inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 size={14} />
                  <span>Discard</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmPreview()}
                  className="min-h-[48px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{busy ? 'Saving...' : 'Use capture'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleDiscardTestCapture}
                className="min-h-[48px] w-full rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-danger,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Trash2 size={14} />
                <span>Discard test capture</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
