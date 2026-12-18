import React, { useEffect, useMemo, useRef, useState } from 'react'

const RECORD_BAR_COUNT = 24
const PLAYBACK_BAR_COUNT = 28

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface VoiceLevelBarsProps {
  /** Normalized decibel level in [0, 1]. */
  level: number
  paused?: boolean
  className?: string
}

/**
 * Live decibel waveform bars shown during active voice capture.
 */
export const VoiceLevelBars: React.FC<VoiceLevelBarsProps> = ({
  level,
  paused = false,
  className = '',
}) => {
  const [bars, setBars] = useState<number[]>(() => Array(RECORD_BAR_COUNT).fill(0.16))
  const clampedLevel = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0))

  useEffect(() => {
    if (paused) return
    const nextHeight = Math.max(0.14, clampedLevel)
    setBars((prev) => [...prev.slice(1), nextHeight])
  }, [clampedLevel, paused])

  const reduced = prefersReducedMotion()

  return (
    <div
      role="img"
      aria-label={paused ? 'Voice waveform paused' : 'Live voice decibel waveform'}
      data-testid="voice-level-wave"
      data-level={clampedLevel.toFixed(2)}
      className={`h-9 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-1 ${className}`}
    >
      {bars.map((v, idx) => {
        const pct = Math.round(Math.max(14, Math.min(100, (paused ? 0.16 : v) * 100)))
        const active = !paused && idx >= bars.length - 4 && v > 0.22
        return (
          <span
            key={idx}
            style={{ height: `${pct}%` }}
            className={`flex-1 max-w-[6px] rounded-full ${
              reduced ? '' : 'transition-[height,background-color] duration-75'
            } ${
              paused
                ? 'bg-[var(--color-line)]'
                : active
                  ? 'bg-[var(--color-accent)]'
                  : 'bg-[var(--color-accent)]/60'
            }`}
          />
        )
      })}
    </div>
  )
}

function buildFallbackEnvelope(seedSource: string, count: number): number[] {
  let hash = 2166136261
  for (let i = 0; i < seedSource.length; i++) {
    hash ^= seedSource.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    hash ^= i * 1103515245 + 12345
    hash = Math.imul(hash, 1664525)
    const norm = ((hash >>> 0) % 1000) / 1000
    const arch = 0.25 + 0.55 * Math.sin(((i + 0.5) / count) * Math.PI)
    out.push(Math.max(0.18, Math.min(0.95, norm * 0.45 + arch * 0.55)))
  }
  return out
}

interface VoiceAudioPlayerProps {
  src: string
  className?: string
  audioClassName?: string
}

/**
 * Audio player paired with a decibel envelope waveform that tracks live playback.
 */
export const VoiceAudioPlayer: React.FC<VoiceAudioPlayerProps> = ({
  src,
  className = '',
  audioClassName = 'w-full h-8',
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fallbackBars = useMemo(() => buildFallbackEnvelope(src, PLAYBACK_BAR_COUNT), [src])
  const [bars, setBars] = useState<number[]>(fallbackBars)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [liveDbBoost, setLiveDbBoost] = useState(0)
  const analyserCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    setBars(fallbackBars)
    setPlaying(false)
    setProgress(0)
  }, [fallbackBars])

  // Decode actual audio buffer amplitude peaks into dB-scaled bars when supported
  useEffect(() => {
    if (!src || typeof window === 'undefined' || typeof fetch !== 'function') return
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return

    let cancelled = false
    const ctx = new AudioCtx()

    void fetch(src)
      .then((res) => res.arrayBuffer())
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        if (cancelled) return
        const channel = decoded.getChannelData(0)
        if (!channel || channel.length === 0) return
        const blockSize = Math.max(1, Math.floor(channel.length / PLAYBACK_BAR_COUNT))
        const sampled: number[] = []
        for (let i = 0; i < PLAYBACK_BAR_COUNT; i++) {
          const start = i * blockSize
          const end = Math.min(channel.length, start + blockSize)
          let sumSq = 0
          for (let j = start; j < end; j++) {
            const sample = channel[j] ?? 0
            sumSq += sample * sample
          }
          const rms = Math.sqrt(sumSq / Math.max(1, end - start))
          const db = 20 * Math.log10(Math.max(rms, 1e-5))
          const normalized = Math.max(0.16, Math.min(1, (db + 55) / 49))
          sampled.push(normalized)
        }
        setBars(sampled)
      })
      .catch(() => {
        // Fallback envelope stays active cleanly if decode is unavailable
      })
      .finally(() => {
        void ctx.close().catch(() => {})
      })

    return () => {
      cancelled = true
      void ctx.close().catch(() => {})
    }
  }, [src])

  // Clean up any attached playback analyser on unmount
  useEffect(() => {
    return () => {
      analyserCleanupRef.current?.()
      analyserCleanupRef.current = null
    }
  }, [])

  // Gentle RMS pulse during playback when analyser is unavailable or silent
  useEffect(() => {
    if (!playing) {
      setLiveDbBoost(0)
      return
    }
    const timer = window.setInterval(() => {
      const el = audioRef.current
      if (el && el.duration && Number.isFinite(el.duration)) {
        setProgress(Math.max(0, Math.min(1, el.currentTime / el.duration)))
      }
      setLiveDbBoost((prev) => (prev > 0.5 ? 0.25 : 0.72))
    }, 110)
    return () => window.clearInterval(timer)
  }, [playing])

  const reduced = prefersReducedMotion()

  return (
    <div className={`min-w-0 space-y-1.5 ${className}`} data-testid="voice-playback-wave">
      <div
        role="img"
        aria-label={playing ? 'Playing voice decibel waveform' : 'Voice recording waveform'}
        data-playing={playing ? 'true' : 'false'}
        className="h-7 px-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-0.5"
      >
        {bars.map((base, idx) => {
          const pos = (idx + 0.5) / bars.length
          const isPlayed = progress > 0 && pos <= progress
          const nearHead = playing && Math.abs(pos - progress) < 0.09
          const dynamic = nearHead && !reduced ? Math.min(1, base + liveDbBoost * 0.25) : base
          const pct = Math.round(Math.max(16, Math.min(100, dynamic * 100)))
          return (
            <span
              key={idx}
              style={{ height: `${pct}%` }}
              className={`flex-1 rounded-full ${
                reduced ? '' : 'transition-[height,background-color] duration-100'
              } ${
                nearHead
                  ? 'bg-[var(--color-accent)]'
                  : isPlayed
                    ? 'bg-[var(--color-accent)]/75'
                    : playing
                      ? 'bg-[var(--color-ink-soft)]/45'
                      : 'bg-[var(--color-line)]'
              }`}
            />
          )
        })}
      </div>

      <audio
        ref={audioRef}
        src={src}
        controls
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setProgress(1)
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget
          if (el.duration && Number.isFinite(el.duration)) {
            setProgress(Math.max(0, Math.min(1, el.currentTime / el.duration)))
          }
        }}
        className={audioClassName}
      />
    </div>
  )
}
