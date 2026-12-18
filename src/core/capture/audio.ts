import { stopMediaStream } from './photo'
import type { RecordedAudioResult } from './types'

export const DEFAULT_AUDIO_MAX_SECONDS = 300
export const DEFAULT_AUDIO_WARNING_SECONDS = 270

const PREFERRED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/webm',
  'audio/mp4',
]

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  for (const mime of PREFERRED_AUDIO_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime
    } catch {
      // Ignore MIME check errors
    }
  }
  return ''
}

export interface AudioRecordingSession {
  stream: MediaStream
  stop: () => Promise<RecordedAudioResult>
  cancel: () => void
  pause: () => void
  resume: () => void
}

export interface RecordAudioOptions {
  maxSeconds?: number
  warningSeconds?: number
  onTick?: (elapsedSec: number, remainingSec: number, warningReached: boolean) => void
  onLevel?: (normalizedDb: number) => void
  onWarning?: (remainingSec: number) => void
  onAutoStop?: (result: RecordedAudioResult) => void
  onError?: (err: Error) => void
}

/**
 * Starts recorded Opus audio capture from an already-open audio MediaStream.
 */
export function recordStreamAudio(
  stream: MediaStream,
  options: RecordAudioOptions & { stopStreamOnFinish?: boolean } = {}
): AudioRecordingSession {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Audio recording is not supported on this device or browser.')
  }

  const maxSeconds = Math.max(5, options.maxSeconds ?? DEFAULT_AUDIO_MAX_SECONDS)
  const warningSeconds = Math.min(
    maxSeconds,
    options.warningSeconds ?? DEFAULT_AUDIO_WARNING_SECONDS
  )
  const maxMs = maxSeconds * 1000
  const shouldStopStream = options.stopStreamOnFinish !== false

  const mimeType = pickSupportedAudioMimeType()
  const recorderOpts: MediaRecorderOptions = mimeType
    ? { mimeType, audioBitsPerSecond: 128_000 }
    : { audioBitsPerSecond: 128_000 }
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, recorderOpts)
  } catch {
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
    } catch {
      recorder = new MediaRecorder(stream)
    }
  }

  const chunks: BlobPart[] = []
  let activeMs = 0
  let segmentStartMs: number | null = Date.now()
  let paused = false
  let settled = false
  let cancelled = false
  let warned = false

  let resolveStop: ((res: RecordedAudioResult) => void) | null = null
  let rejectStop: ((err: Error) => void) | null = null

  const getElapsedMs = () => {
    const running = !paused && segmentStartMs !== null ? Date.now() - segmentStartMs : 0
    return Math.min(maxMs, Math.max(0, activeMs + running))
  }

  const finishStream = () => {
    if (shouldStopStream) stopMediaStream(stream)
  }

  let levelTimer: number | null = null
  let audioCtx: AudioContext | null = null
  let analyserSource: MediaStreamAudioSourceNode | null = null

  if (options.onLevel && typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AudioCtx) {
      try {
        audioCtx = new AudioCtx()
        analyserSource = audioCtx.createMediaStreamSource(stream)
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 256
        analyserSource.connect(analyser)
        const samples = new Uint8Array(analyser.fftSize)
        levelTimer = window.setInterval(() => {
          if (settled || cancelled || paused) return
          analyser.getByteTimeDomainData(samples)
          let sumSq = 0
          for (let i = 0; i < samples.length; i++) {
            const norm = ((samples[i] ?? 128) - 128) / 128
            sumSq += norm * norm
          }
          const rms = Math.sqrt(sumSq / samples.length)
          const db = 20 * Math.log10(Math.max(rms, 1e-5))
          const level = Math.max(0, Math.min(1, (db + 55) / 49))
          options.onLevel?.(level)
        }, 80)
      } catch {
        // Ignore AudioContext initialization failures; recording continues without meter
      }
    }
  }

  const clearTimers = () => {
    window.clearInterval(tickTimer)
    if (levelTimer !== null) {
      window.clearInterval(levelTimer)
      levelTimer = null
    }
    try {
      analyserSource?.disconnect()
    } catch {
      // Ignore disconnect errors
    }
    analyserSource = null
    if (audioCtx) {
      void audioCtx.close().catch(() => {})
      audioCtx = null
    }
  }

  recorder.ondataavailable = (ev: BlobEvent) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data)
  }

  recorder.onerror = () => {
    clearTimers()
    finishStream()
    if (!settled) {
      settled = true
      const err = new Error('Audio recording stopped unexpectedly.')
      options.onError?.(err)
      rejectStop?.(err)
    }
  }

  recorder.onstop = () => {
    clearTimers()
    finishStream()
    if (cancelled) return
    const elapsedMs = getElapsedMs()
    const finalMime = recorder.mimeType || mimeType || 'audio/webm'
    const blob = new Blob(chunks, { type: finalMime })
    const result: RecordedAudioResult = {
      blob,
      mimeType: finalMime,
      durationMs: elapsedMs,
      sizeBytes: blob.size,
      elapsedMs,
    }
    if (!settled) {
      settled = true
      if (resolveStop) resolveStop(result)
      else options.onAutoStop?.(result)
    }
  }

  options.onTick?.(0, maxSeconds, false)
  const tickTimer = window.setInterval(() => {
    if (settled || cancelled) return
    const elapsedMs = getElapsedMs()
    const elapsedSec = Math.floor(elapsedMs / 1000)
    const remainingSec = Math.max(0, maxSeconds - elapsedSec)
    if (!warned && elapsedSec >= warningSeconds) {
      warned = true
      options.onWarning?.(remainingSec)
    }
    options.onTick?.(elapsedSec, remainingSec, warned)
    if (elapsedMs >= maxMs && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        finishStream()
      }
    }
  }, 250)

  recorder.start(250)

  return {
    stream,
    pause: () => {
      if (paused || recorder.state !== 'recording') return
      try {
        recorder.pause()
        if (segmentStartMs !== null) {
          activeMs += Date.now() - segmentStartMs
          segmentStartMs = null
        }
        paused = true
      } catch {
        // Ignore pause errors on platforms lacking pause()
      }
    },
    resume: () => {
      if (!paused || recorder.state !== 'paused') return
      try {
        recorder.resume()
        segmentStartMs = Date.now()
        paused = false
      } catch {
        // Ignore resume errors
      }
    },
    stop: () => {
      if (cancelled) {
        return Promise.reject(new Error('Audio recording was cancelled.'))
      }
      if (recorder.state === 'inactive') {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm'
        const blob = new Blob(chunks, { type: finalMime })
        const elapsedMs = getElapsedMs()
        return Promise.resolve({
          blob,
          mimeType: finalMime,
          durationMs: elapsedMs,
          sizeBytes: blob.size,
          elapsedMs,
        })
      }
      return new Promise<RecordedAudioResult>((resolve, reject) => {
        resolveStop = resolve
        rejectStop = reject
        try {
          recorder.stop()
        } catch (err) {
          clearTimers()
          finishStream()
          reject(err instanceof Error ? err : new Error('Failed to stop audio recording.', { cause: err }))
        }
      })
    },
    cancel: () => {
      if (cancelled) return
      cancelled = true
      settled = true
      clearTimers()
      try {
        if (recorder.state !== 'inactive') recorder.stop()
      } catch {
        // Ignore stop errors
      }
      finishStream()
      chunks.length = 0
      rejectStop?.(new Error('Audio recording cancelled.'))
    },
  }
}

export async function recordAudio(
  options: RecordAudioOptions = {}
): Promise<AudioRecordingSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access is not supported in this environment.')
  }
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
        sampleRate: 48_000,
        sampleSize: 16,
      },
      video: false,
    })
  } catch {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
  }
  try {
    return recordStreamAudio(stream, { ...options, stopStreamOnFinish: true })
  } catch (err) {
    stopMediaStream(stream)
    throw err
  }
}
