import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Mic, Pause, Play, Square, X } from 'lucide-react'
import type { MediaAnswerValue, MediaRecord, VoiceQubitConfig } from '../../data/types'
import { MediaRepository } from '../../data/repositories'
import {
  DEFAULT_AUDIO_MAX_SECONDS,
  recordAudio,
  type AudioRecordingSession,
} from '../../core/capture'
import { getMediaUrl, revokeMediaUrl, saveMedia } from '../../core/media'
import { VoiceAudioPlayer, VoiceLevelBars } from '../components/VoiceWaveform'

interface VoiceWidgetProps {
  label: string
  value: MediaAnswerValue | undefined
  config?: VoiceQubitConfig
  onChange?: (val: MediaAnswerValue | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

export const VoiceWidget: React.FC<VoiceWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const maxSeconds = Math.min(DEFAULT_AUDIO_MAX_SECONDS, config?.maxSeconds ?? DEFAULT_AUDIO_MAX_SECONDS)
  const warningSeconds = Math.max(10, Math.min(maxSeconds - 15, Math.floor(maxSeconds * 0.9)))
  const mediaIds = useMemo(() => value?.mediaIds ?? [], [value?.mediaIds])

  const [records, setRecords] = useState<MediaRecord[]>([])
  const [urlsById, setUrlsById] = useState<Record<string, string>>({})
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [dbLevel, setDbLevel] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [warningReached, setWarningReached] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const sessionRef = useRef<AudioRecordingSession | null>(null)
  const urlMapRef = useRef<Map<string, string>>(new Map())

  const cleanupUrls = useCallback(() => {
    for (const u of urlMapRef.current.values()) revokeMediaUrl(u)
    urlMapRef.current.clear()
  }, [])

  useEffect(() => {
    let cancelled = false
    if (mediaIds.length === 0) {
      cleanupUrls()
      setRecords([])
      setUrlsById({})
      return
    }
    const activeIdSet = new Set(mediaIds)
    void new MediaRepository()
      .getByIds(mediaIds)
      .then(async (recs) => {
        if (cancelled) return
        setRecords(recs)

        for (const [cachedId, cachedUrl] of urlMapRef.current.entries()) {
          if (!activeIdSet.has(cachedId)) {
            revokeMediaUrl(cachedUrl)
            urlMapRef.current.delete(cachedId)
          }
        }

        const nextUrls: Record<string, string> = {}
        for (const r of recs) {
          const existingUrl = urlMapRef.current.get(r.id)
          if (existingUrl) {
            nextUrls[r.id] = existingUrl
            continue
          }
          const u = await getMediaUrl(r.id)
          if (cancelled) {
            if (u) revokeMediaUrl(u)
            return
          }
          if (u) {
            urlMapRef.current.set(r.id, u)
            nextUrls[r.id] = u
          }
        }
        setUrlsById(nextUrls)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [mediaIds, cleanupUrls])

  useEffect(() => {
    return () => {
      sessionRef.current?.cancel()
      cleanupUrls()
    }
  }, [cleanupUrls])

  const persistAudioBlob = async (blob: Blob, mimeType: string, durationMs: number) => {
    const saved = await saveMedia({
      kind: 'audio',
      blob,
      mime: mimeType,
      durationSec: Math.max(1, Math.round(durationMs / 1000)),
      source: 'recorder',
    })
    onChange?.({ mediaIds: [...mediaIds, saved.id] })
  }

  const startRecording = async () => {
    if (disabled || recording) return
    setErrorMsg(null)
    setElapsedSec(0)
    setWarningReached(false)
    setPaused(false)
    try {
      const sess = await recordAudio({
        maxSeconds,
        warningSeconds,
        onTick: (sec, _rem, warn) => {
          setElapsedSec(sec)
          setWarningReached(warn)
        },
        onLevel: (level) => {
          setDbLevel(level)
        },
        onAutoStop: async (res) => {
          sessionRef.current = null
          setRecording(false)
          setDbLevel(0)
          try {
            await persistAudioBlob(res.blob, res.mimeType, res.durationMs)
          } catch (err: unknown) {
            setErrorMsg(err instanceof Error ? err.message : 'Unable to save audio clip.')
          }
        },
        onError: (err) => {
          sessionRef.current = null
          setRecording(false)
          setDbLevel(0)
          setErrorMsg(err.message)
        },
      })
      sessionRef.current = sess
      setRecording(true)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start audio recording.')
    }
  }

  const stopAndSave = async () => {
    const sess = sessionRef.current
    if (!sess) return
    sessionRef.current = null
    setRecording(false)
    setDbLevel(0)
    try {
      const res = await sess.stop()
      await persistAudioBlob(res.blob, res.mimeType, res.durationMs)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save audio clip.')
    }
  }

  const removeClip = async (id: string) => {
    if (disabled) return
    const next = mediaIds.filter((x) => x !== id)
    onChange?.(next.length > 0 ? { mediaIds: next } : undefined)
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div className="h-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs flex items-center gap-1.5 ${labelClass}`}>
          <Mic size={13} className="text-[var(--color-accent)] shrink-0" />
          <span>{label}</span>
        </span>
        <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
          Max {formatClock(maxSeconds)}
        </span>
      </div>

      {records.length > 0 && (
        <div className="space-y-1.5">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1.5"
            >
              {urlsById[rec.id] ? (
                <VoiceAudioPlayer src={urlsById[rec.id]} className="flex-1" />
              ) : (
                <span className="flex-1 text-[10px] text-[var(--color-ink-soft)] px-2">
                  Audio ({formatClock(rec.durationSec ?? 0)})
                </span>
              )}
              {!disabled && (
                <button
                  type="button"
                  data-icon-id="tag_remove"
                  aria-label="Remove voice clip"
                  onClick={() => void removeClip(rec.id)}
                  className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-danger)] shrink-0"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-[11px] font-semibold text-[var(--color-danger)]">
          {errorMsg}
        </p>
      )}

      {!disabled &&
        (recording ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className={warningReached ? 'text-[var(--color-warn)]' : 'text-[var(--color-accent)]'}>
                {paused ? 'Paused' : warningReached ? 'Almost at limit' : 'Recording'}
              </span>
              <span className="tabular-nums text-[var(--color-ink)]">
                {formatClock(elapsedSec)} / {formatClock(maxSeconds)}
              </span>
            </div>
            <VoiceLevelBars level={dbLevel} paused={paused} />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const s = sessionRef.current
                  if (!s) return
                  if (paused) {
                    s.resume()
                    setPaused(false)
                  } else {
                    s.pause()
                    setPaused(true)
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] inline-flex items-center gap-1"
              >
                {paused ? <Play size={11} /> : <Pause size={11} />}
                <span>{paused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={() => void stopAndSave()}
                className="flex-1 py-1.5 px-3 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold inline-flex items-center justify-center gap-1"
              >
                <Square size={10} fill="currentColor" />
                <span>Stop &amp; Save</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void startRecording()}
            className="w-full py-2 px-3 rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)]/80 hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5"
          >
            <Mic size={13} className="text-[var(--color-accent)]" />
            <span>{records.length > 0 ? 'Record another clip' : 'Record audio'}</span>
          </button>
        ))}
    </div>
  )
}
