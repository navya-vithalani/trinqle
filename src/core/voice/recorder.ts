import type { MicPermissionState, VoiceRecordingResult } from './types'

export const VOICE_WARNING_MS = 270_000 // 4 minutes 30 seconds
export const VOICE_HARD_LIMIT_MS = 300_000 // 5 minutes

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
]

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  for (const mime of PREFERRED_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime
      }
    } catch {
      // Ignore MIME probe errors
    }
  }
  return ''
}

export function isVoiceRecordingSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  )
}

export async function getMicrophonePermissionState(): Promise<MicPermissionState> {
  if (!isVoiceRecordingSupported()) return 'unsupported'
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      })
      if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
        return status.state
      }
    }
  } catch {
    // Some WebViews do not implement microphone permissions.query
  }
  return 'unknown'
}

export interface RecorderSession {
  stop: () => Promise<VoiceRecordingResult>
  cancel: () => void
  getElapsedMs: () => number
}

export interface StartRecordingOptions {
  maxDurationMs?: number
  warningAtMs?: number
  onWarning?: () => void
  onMaxLimitReached?: (result: VoiceRecordingResult) => void
  onTick?: (elapsedMs: number) => void
  onError?: (err: Error) => void
}

export class MicPermissionError extends Error {
  readonly blockedPermanently: boolean

  constructor(message: string, blockedPermanently: boolean, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'MicPermissionError'
    this.blockedPermanently = blockedPermanently
  }
}

export async function startVoiceRecording(
  options: StartRecordingOptions = {}
): Promise<RecorderSession> {
  if (!isVoiceRecordingSupported()) {
    throw new Error('Microphone recording is not supported on this device or browser.')
  }

  const prePerm = await getMicrophonePermissionState()
  if (prePerm === 'denied') {
    throw new MicPermissionError(
      'Microphone access is blocked. Open system or browser settings to allow Microphone for Trinqle.',
      true
    )
  }

  let stream: MediaStream
  const startRequestMs = Date.now()
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (err: unknown) {
    const elapsedSincePrompt = Date.now() - startRequestMs
    const errName = err instanceof DOMException ? err.name : ''
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      // Android WebView / Chrome returns NotAllowedError immediately (<350ms) when "Don't ask again" is set
      const afterPerm = await getMicrophonePermissionState()
      const blocked = afterPerm === 'denied' || elapsedSincePrompt < 350
      throw new MicPermissionError(
        blocked
          ? 'Microphone permission was blocked. Enable Microphone for Trinqle in your device Settings.'
          : 'Microphone permission was denied. Tap Try again to allow recording.',
        blocked,
        err
      )
    }
    if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      throw new Error('No microphone was found on this device.', { cause: err })
    }
    throw err instanceof Error ? err : new Error('Unable to access the microphone.', { cause: err })
  }

  const mimeType = pickSupportedAudioMimeType()
  let recorder: MediaRecorder
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  } catch {
    recorder = new MediaRecorder(stream)
  }

  const chunks: BlobPart[] = []
  const startedAt = Date.now()
  const maxMs = options.maxDurationMs ?? VOICE_HARD_LIMIT_MS
  const warnMs = options.warningAtMs ?? VOICE_WARNING_MS

  let warningFired = false
  let settled = false
  let cancelled = false

  const stopTracks = () => {
    for (const track of stream.getTracks()) {
      try {
        track.stop()
      } catch {
        // Ignore stop errors
      }
    }
  }

  let warnTimer: number | undefined

  const clearTimers = () => {
    window.clearInterval(tickTimer)
    if (warnTimer !== undefined) window.clearTimeout(warnTimer)
    window.clearTimeout(hardStopTimer)
  }

  let resolveStop: ((res: VoiceRecordingResult) => void) | null = null
  let rejectStop: ((err: Error) => void) | null = null

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data)
    }
  }

  recorder.onerror = () => {
    clearTimers()
    stopTracks()
    if (!settled) {
      settled = true
      const err = new Error('Recording stopped unexpectedly.')
      options.onError?.(err)
      rejectStop?.(err)
    }
  }

  recorder.onstop = () => {
    clearTimers()
    stopTracks()
    if (cancelled) return
    const durationMs = Math.max(0, Date.now() - startedAt)
    const finalMime = recorder.mimeType || mimeType || 'audio/webm'
    const blob = new Blob(chunks, { type: finalMime })
    const result: VoiceRecordingResult = {
      blob,
      mimeType: finalMime,
      durationMs,
    }
    if (!settled) {
      settled = true
      if (resolveStop) {
        resolveStop(result)
      } else {
        options.onMaxLimitReached?.(result)
      }
    }
  }

  const tickTimer = window.setInterval(() => {
    options.onTick?.(Date.now() - startedAt)
  }, 250)

  if (warnMs > 0 && warnMs < maxMs) {
    warnTimer = window.setTimeout(() => {
      if (!warningFired && !settled && !cancelled) {
        warningFired = true
        options.onWarning?.()
      }
    }, warnMs)
  }

  const hardStopTimer = window.setTimeout(() => {
    if (!settled && !cancelled && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        stopTracks()
      }
    }
  }, maxMs)

  recorder.start(250)

  return {
    getElapsedMs: () => Date.now() - startedAt,
    stop: () => {
      if (cancelled) {
        return Promise.reject(new Error('Recording was cancelled.'))
      }
      if (recorder.state === 'inactive') {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm'
        return Promise.resolve({
          blob: new Blob(chunks, { type: finalMime }),
          mimeType: finalMime,
          durationMs: Math.max(0, Date.now() - startedAt),
        })
      }
      return new Promise<VoiceRecordingResult>((resolve, reject) => {
        resolveStop = resolve
        rejectStop = reject
        try {
          recorder.stop()
        } catch (err) {
          clearTimers()
          stopTracks()
          reject(err instanceof Error ? err : new Error('Failed to stop recording.'))
        }
      })
    },
    cancel: () => {
      if (cancelled) return
      cancelled = true
      settled = true
      clearTimers()
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop()
        }
      } catch {
        // Ignore stop errors on cancel
      }
      stopTracks()
      chunks.length = 0
      rejectStop?.(new Error('Recording cancelled.'))
    },
  }
}
