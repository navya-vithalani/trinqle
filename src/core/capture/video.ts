import { openCameraStream, stopMediaStream } from './photo'
import type { RecordedVideoResult } from './types'

export const DEFAULT_VIDEO_MAX_SECONDS = 20
export const CAMERA_SCREEN_VIDEO_MAX_SECONDS = 30

const PREFERRED_VIDEO_MIMES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
]

export function pickSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  for (const mime of PREFERRED_VIDEO_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime
      }
    } catch {
      // Ignore MIME check failures
    }
  }
  return ''
}

export interface VideoRecordingSession {
  stream: MediaStream
  stop: () => Promise<RecordedVideoResult>
  cancel: () => void
}

export interface RecordVideoOptions {
  maxSeconds?: number
  facingMode?: 'environment' | 'user'
  onTick?: (remainingSeconds: number, elapsedMs: number) => void
  onAutoStop?: (result: RecordedVideoResult) => void
  onError?: (err: Error) => void
}

export interface RecordStreamVideoOptions {
  maxSeconds?: number
  stopStreamOnFinish?: boolean
  onTick?: (remainingSeconds: number, elapsedMs: number) => void
  onAutoStop?: (result: RecordedVideoResult) => void
  onError?: (err: Error) => void
}

/**
 * Starts transient video recording in memory from an already-open MediaStream,
 * enforcing a strict maxSeconds auto-stop and countdown ticks.
 */
export function recordStreamVideo(
  stream: MediaStream,
  options: RecordStreamVideoOptions = {}
): VideoRecordingSession {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported on this device or browser.')
  }

  const maxSeconds = Math.max(1, options.maxSeconds ?? DEFAULT_VIDEO_MAX_SECONDS)
  const maxMs = maxSeconds * 1000
  const shouldStopStream = options.stopStreamOnFinish !== false

  const mimeType = pickSupportedVideoMimeType()
  let recorder: MediaRecorder
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  } catch {
    recorder = new MediaRecorder(stream)
  }

  const chunks: BlobPart[] = []
  const startedAt = Date.now()
  let settled = false
  let cancelled = false

  let resolveStop: ((res: RecordedVideoResult) => void) | null = null
  let rejectStop: ((err: Error) => void) | null = null

  const clearTimers = () => {
    window.clearInterval(tickTimer)
    window.clearTimeout(autoStopTimer)
  }

  const finishStream = () => {
    if (shouldStopStream) {
      stopMediaStream(stream)
    }
  }

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data)
    }
  }

  recorder.onerror = () => {
    clearTimers()
    finishStream()
    if (!settled) {
      settled = true
      const err = new Error('Video recording stopped unexpectedly.')
      options.onError?.(err)
      rejectStop?.(err)
    }
  }

  recorder.onstop = () => {
    clearTimers()
    finishStream()
    if (cancelled) return
    const elapsedMs = Math.max(0, Date.now() - startedAt)
    const finalMime = recorder.mimeType || mimeType || 'video/webm'
    const blob = new Blob(chunks, { type: finalMime })
    const result: RecordedVideoResult = {
      blob,
      mimeType: finalMime,
      durationMs: Math.min(elapsedMs, maxMs),
      sizeBytes: blob.size,
      elapsedMs,
    }
    if (!settled) {
      settled = true
      if (resolveStop) {
        resolveStop(result)
      } else {
        options.onAutoStop?.(result)
      }
    }
  }

  options.onTick?.(maxSeconds, 0)
  const tickTimer = window.setInterval(() => {
    const elapsed = Date.now() - startedAt
    const remaining = Math.max(0, Math.ceil((maxMs - elapsed) / 1000))
    options.onTick?.(remaining, elapsed)
  }, 250)

  const autoStopTimer = window.setTimeout(() => {
    if (!settled && !cancelled && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        finishStream()
      }
    }
  }, maxMs)

  recorder.start(250)

  return {
    stream,
    stop: () => {
      if (cancelled) {
        return Promise.reject(new Error('Video recording was cancelled.'))
      }
      if (recorder.state === 'inactive') {
        const finalMime = recorder.mimeType || mimeType || 'video/webm'
        const blob = new Blob(chunks, { type: finalMime })
        const elapsedMs = Math.max(0, Date.now() - startedAt)
        return Promise.resolve({
          blob,
          mimeType: finalMime,
          durationMs: Math.min(elapsedMs, maxMs),
          sizeBytes: blob.size,
          elapsedMs,
        })
      }
      return new Promise<RecordedVideoResult>((resolve, reject) => {
        resolveStop = resolve
        rejectStop = reject
        try {
          recorder.stop()
        } catch (err) {
          clearTimers()
          finishStream()
          reject(err instanceof Error ? err : new Error('Failed to stop video recording.', { cause: err }))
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
      finishStream()
      chunks.length = 0
      rejectStop?.(new Error('Video recording cancelled.'))
    },
  }
}

/**
 * Opens a camera+mic MediaStream and starts transient video recording in memory,
 * enforcing a strict maxSeconds auto-stop (default 20s) and releasing all tracks.
 */
export async function recordVideo(
  options: RecordVideoOptions = {}
): Promise<VideoRecordingSession> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported on this device or browser.')
  }

  const stream = await openCameraStream({
    facingMode: options.facingMode ?? 'environment',
    audio: true,
  })
  try {
    return recordStreamVideo(stream, {
      maxSeconds: options.maxSeconds,
      stopStreamOnFinish: true,
      onTick: options.onTick,
      onAutoStop: options.onAutoStop,
      onError: options.onError,
    })
  } catch (err) {
    stopMediaStream(stream)
    throw err
  }
}
