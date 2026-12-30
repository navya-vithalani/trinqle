import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, Play, Plus, Video, X } from 'lucide-react'
import type { MediaAnswerValue, MediaQubitConfig, MediaRecord } from '../../data/types'
import { MediaRepository } from '../../data/repositories'
import {
  pickGalleryMedia,
  type GalleryPickResult,
} from '../../core/capture'
import { getMediaUrl, revokeMediaUrl, saveMedia } from '../../core/media'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { CameraCaptureModal } from '../capture/CameraCaptureModal'
import { PhotoViewer, type PhotoViewerItem } from '../components/PhotoViewer'

interface MediaWidgetProps {
  label: string
  value: MediaAnswerValue | undefined
  config?: MediaQubitConfig
  onChange?: (val: MediaAnswerValue | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const MediaWidget: React.FC<MediaWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [viewerIdx, setViewerIdx] = useState<number | null>(null)
  const [videoPreviewId, setVideoPreviewId] = useState<string | null>(null)
  const [records, setRecords] = useState<MediaRecord[]>([])
  const [urlsById, setUrlsById] = useState<Record<string, string>>({})
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const urlMapRef = useRef<Map<string, string>>(new Map())

  useBackLayer(sheetOpen && !cameraOpen, () => setSheetOpen(false), { scrollLock: true })
  useBackLayer(viewerIdx !== null, () => setViewerIdx(null), { scrollLock: true })
  useBackLayer(videoPreviewId !== null, () => setVideoPreviewId(null), { scrollLock: true })

  const allows = config?.allows ?? 'both'
  const allowPhoto = allows === 'photo' || allows === 'both'
  const allowVideo = allows === 'video' || allows === 'both'
  const maxVideoSeconds = Math.min(30, config?.maxSeconds ?? 30)
  const maxPhotos = config?.maxPhotos
  const mediaIds = useMemo(() => value?.mediaIds ?? [], [value?.mediaIds])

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

        // Revoke only URLs whose media ID is no longer in this widget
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
          const u = await getMediaUrl(r.id, { preferThumb: r.kind === 'photo' })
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
    return () => cleanupUrls()
  }, [cleanupUrls])

  const photoCount = records.filter((r) => r.kind === 'photo').length
  const photoLimitReached = typeof maxPhotos === 'number' && photoCount >= maxPhotos

  const appendSavedPick = async (picked: GalleryPickResult) => {
    setErrorMsg(null)
    setBusy(true)
    try {
      if (picked.kind === 'photo') {
        if (photoLimitReached) {
          setErrorMsg(`Limit of ${maxPhotos} photos reached.`)
          return
        }
        const saved = await saveMedia({
          kind: 'photo',
          blob: picked.result.blob,
          mime: picked.result.blob.type || 'image/jpeg',
          width: picked.result.width,
          height: picked.result.height,
          source: picked.result.source,
        })
        onChange?.({ mediaIds: [...mediaIds, saved.id] })
      } else {
        const saved = await saveMedia({
          kind: 'video',
          blob: picked.result.blob,
          mime: picked.result.mimeType,
          durationSec: Math.max(1, Math.round(picked.result.durationMs / 1000)),
          source: 'camera',
        })
        onChange?.({ mediaIds: [...mediaIds, saved.id] })
      }
      setSheetOpen(false)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save media.')
    } finally {
      setBusy(false)
    }
  }

  const handleGalleryBrowse = async () => {
    setErrorMsg(null)
    setBusy(true)
    try {
      const effectiveAllows = photoLimitReached && allowVideo ? 'video' : allows
      const picked = await pickGalleryMedia({
        allows: effectiveAllows,
        maxVideoSeconds,
      })
      await appendSavedPick(picked)
    } catch (err: unknown) {
      if (err instanceof Error && /cancelled/i.test(err.message)) return
      setErrorMsg(err instanceof Error ? err.message : 'Unable to pick from gallery.')
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveItem = async (id: string) => {
    if (disabled) return
    const nextIds = mediaIds.filter((x) => x !== id)
    onChange?.(nextIds.length > 0 ? { mediaIds: nextIds } : undefined)
  }

  const badgeText =
    allows === 'photo'
      ? `Photo${maxPhotos ? ` (max ${maxPhotos})` : ''}`
      : allows === 'video'
        ? `Video (max ${maxVideoSeconds}s)`
        : `Photo & Video (max ${maxVideoSeconds}s)`

  const photoRecords = records.filter((r) => r.kind === 'photo')
  const photoViewerItems: PhotoViewerItem[] = photoRecords
    .map((r) => ({
      id: r.id,
      url: urlsById[r.id] || '',
      caption: r.caption,
    }))
    .filter((p) => Boolean(p.url))

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  const canAddMore = !disabled && (allowVideo || !photoLimitReached)

  return (
    <>
      <div className="w-full h-full min-h-[9rem] p-2 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 flex flex-col gap-1.5 overflow-hidden">
        <div className="flex items-center justify-between gap-1 shrink-0">
          <span className={`text-xs leading-tight break-words min-w-0 ${labelClass}`}>{label}</span>
          <div className="flex items-center gap-1 shrink-0">
            {mediaIds.length === 0 && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
                {badgeText}
              </span>
            )}
            {records.length > 0 && canAddMore && (
              <button
                type="button"
                data-icon-id="form_add_section"
                aria-label="Add photo or video"
                onClick={() => {
                  setErrorMsg(null)
                  setSheetOpen(true)
                }}
                className="w-6 h-6 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-accent)] hover:border-[var(--color-accent)] flex items-center justify-center shadow-xs"
              >
                <Plus size={13} strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>

        {records.length > 0 ? (
          <div
            className={`flex-1 min-h-0 ${
              records.length === 1
                ? 'flex'
                : 'grid grid-cols-2 gap-1 overflow-y-auto'
            }`}
          >
            {records.map((rec) => {
              const url = urlsById[rec.id]
              return (
                <div
                  key={rec.id}
                  className={`relative rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden ${
                    records.length === 1 ? 'w-full h-full min-h-[7rem]' : 'aspect-square'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (rec.kind === 'photo') {
                        const idx = photoRecords.findIndex((p) => p.id === rec.id)
                        if (idx >= 0) setViewerIdx(idx)
                      } else {
                        setVideoPreviewId(rec.id)
                      }
                    }}
                    className="w-full h-full flex items-center justify-center"
                  >
                    {rec.kind === 'photo' && url ? (
                      <img src={url} alt={rec.caption || label} className="w-full h-full object-cover" />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[var(--color-accent)]">
                        <Play size={18} />
                        <span>{rec.durationSec ? `${rec.durationSec}s` : 'Video'}</span>
                      </div>
                    )}
                  </button>
                  {!disabled && (
                    <button
                      type="button"
                      data-icon-id="tag_remove"
                      aria-label="Remove media"
                      onClick={() => void handleRemoveItem(rec.id)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[var(--color-surface)]/90 border border-[var(--color-line)] text-[var(--color-ink)] flex items-center justify-center"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          !disabled && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null)
                setSheetOpen(true)
              }}
              className="flex-1 min-h-[5.5rem] w-full py-2 px-2.5 rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)]/80 hover:border-[var(--color-accent)] flex items-center justify-center gap-2 text-xs font-bold text-[var(--color-ink)]"
            >
              {allowPhoto && <Camera size={15} className="text-[var(--color-accent)]" />}
              {allowVideo && <Video size={15} className="text-[var(--color-accent)]" />}
              <span>Tap to add media</span>
            </button>
          )
        )}
      </div>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`${label} media options`}
        >
          <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-ink)]">{label}</h3>
                <p className="text-[11px] text-[var(--color-ink-soft)]">{badgeText}</p>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setSheetOpen(false)}
                className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
              >
                <X size={15} />
              </button>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-semibold text-[var(--color-danger)]">
                {errorMsg}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || (!allowPhoto && !allowVideo) || (allows === 'photo' && photoLimitReached)}
                onClick={() => setCameraOpen(true)}
                className="flex flex-col items-center gap-1.5 p-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-40"
              >
                <Camera size={18} className="text-[var(--color-accent)]" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                disabled={busy || (allows === 'photo' && photoLimitReached)}
                onClick={() => void handleGalleryBrowse()}
                className="flex flex-col items-center gap-1.5 p-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-40"
              >
                <ImageIcon size={18} className="text-[var(--color-accent)]" />
                <span>Gallery</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <CameraCaptureModal
        isOpen={cameraOpen}
        allows={photoLimitReached && allowVideo ? 'video' : allows}
        maxVideoSeconds={maxVideoSeconds}
        onClose={() => setCameraOpen(false)}
        onConfirmMedia={appendSavedPick}
      />

      {viewerIdx !== null && photoViewerItems.length > 0 && (
        <PhotoViewer
          isOpen
          photos={photoViewerItems}
          initialIndex={viewerIdx}
          onClose={() => setViewerIdx(null)}
        />
      )}

      {videoPreviewId && urlsById[videoPreviewId] && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[var(--color-ink)]/75"
          role="dialog"
          aria-modal="true"
          aria-label="Video preview"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setVideoPreviewId(null)}
                className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>
            <video
              src={urlsById[videoPreviewId]}
              controls
              playsInline
              className="w-full max-h-[60vh] rounded-xl bg-[var(--color-ink)]"
            />
          </div>
        </div>
      )}
    </>
  )
}
