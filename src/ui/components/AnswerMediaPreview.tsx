import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MediaRepository } from '../../data/repositories'
import type { MediaRecord } from '../../data/types'
import type { DayPageMediaAsset } from '../../core/dayPage'
import { getMediaUrl, revokeMediaUrl } from '../../core/media'
import { PhotoViewer, type PhotoViewerItem } from './PhotoViewer'

interface AnswerMediaPreviewProps {
  mediaIds: readonly string[]
  /** Optional pre-resolved media assets map (e.g., from DayPageBundle). */
  preloadedAssets?: Map<string, DayPageMediaAsset>
  /** Optional handler to open an external PhotoViewer. If omitted, component opens its own viewer. */
  onInspectPhoto?: (mediaId: string) => void
  compact?: boolean
}

/**
 * Shared inline media renderer for read-only views (Day Page, Entries modal,
 * Day Review, Archive History, Chart point detail). Supports photos (tappable),
 * voice notes (audio controls), and videos (video controls).
 */
export const AnswerMediaPreview: React.FC<AnswerMediaPreviewProps> = ({
  mediaIds,
  preloadedAssets,
  onInspectPhoto,
  compact = false,
}) => {
  const [loadedAssets, setLoadedAssets] = useState<Map<string, DayPageMediaAsset>>(new Map())
  const [localViewerIdx, setLocalViewerIdx] = useState<number | null>(null)
  const ownedUrlsRef = useRef<string[]>([])

  const missingIds = useMemo(() => {
    if (!preloadedAssets) return mediaIds
    return mediaIds.filter((id) => !preloadedAssets.has(id))
  }, [mediaIds, preloadedAssets])

  const missingKey = missingIds.join('|')

  useEffect(() => {
    for (const u of ownedUrlsRef.current) revokeMediaUrl(u)
    ownedUrlsRef.current = []

    if (missingIds.length === 0) {
      setLoadedAssets(new Map())
      return
    }

    let cancelled = false
    void new MediaRepository()
      .getByIds([...missingIds])
      .then(async (recs: MediaRecord[]) => {
        if (cancelled) return
        const next = new Map<string, DayPageMediaAsset>()
        const owned: string[] = []
        for (const r of recs) {
          const thumbUrl = r.kind === 'photo' ? await getMediaUrl(r.id, { preferThumb: true }) : undefined
          const fullUrl = await getMediaUrl(r.id)
          if (thumbUrl) owned.push(thumbUrl)
          if (fullUrl && fullUrl !== thumbUrl) owned.push(fullUrl)
          if (cancelled) {
            for (const u of owned) revokeMediaUrl(u)
            return
          }
          const primaryUrl = fullUrl || thumbUrl
          if (!primaryUrl) continue
          next.set(r.id, {
            mediaId: r.id,
            kind: r.kind,
            url: primaryUrl,
            thumbUrl: thumbUrl || undefined,
            fullUrl: fullUrl || primaryUrl,
            caption: r.caption,
          })
        }
        ownedUrlsRef.current = owned
        setLoadedAssets(next)
      })
      .catch(() => {})

    return () => {
      cancelled = true
      for (const u of ownedUrlsRef.current) revokeMediaUrl(u)
      ownedUrlsRef.current = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey])

  const resolvedAssets = useMemo(() => {
    const out: DayPageMediaAsset[] = []
    for (const id of mediaIds) {
      const asset = preloadedAssets?.get(id) ?? loadedAssets.get(id)
      if (asset) out.push(asset)
    }
    return out
  }, [mediaIds, preloadedAssets, loadedAssets])

  const localPhotoItems: PhotoViewerItem[] = useMemo(
    () =>
      resolvedAssets
        .filter((a) => a.kind === 'photo')
        .map((a) => ({
          id: a.mediaId,
          url: a.fullUrl || a.url,
          caption: a.caption,
        })),
    [resolvedAssets]
  )

  if (mediaIds.length === 0) return null
  if (resolvedAssets.length === 0) {
    return (
      <span className="text-[11px] text-[var(--color-ink-soft)] italic">
        {mediaIds.length} media attachment{mediaIds.length === 1 ? '' : 's'}
      </span>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 pt-1" data-no-card-swipe="true">
        {resolvedAssets.map((asset) => {
          if (asset.kind === 'photo') {
            return (
              <button
                key={asset.mediaId}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  if (onInspectPhoto) {
                    onInspectPhoto(asset.mediaId)
                  } else {
                    const idx = localPhotoItems.findIndex((p) => p.id === asset.mediaId)
                    if (idx >= 0) setLocalViewerIdx(idx)
                  }
                }}
                aria-label="Inspect photo"
                className={`${compact ? 'w-14 h-14' : 'w-16 h-16'} rounded-xl overflow-hidden border border-[var(--color-line)] bg-[var(--color-surface)] shrink-0`}
              >
                <img
                  src={asset.thumbUrl || asset.url}
                  alt={asset.caption || ''}
                  className="w-full h-full object-cover"
                />
              </button>
            )
          }

          if (asset.kind === 'audio') {
            return (
              <audio
                key={asset.mediaId}
                controls
                preload="metadata"
                src={asset.fullUrl || asset.url}
                onClick={(e) => e.stopPropagation()}
                className="h-8 max-w-full"
              />
            )
          }

          return (
            <video
              key={asset.mediaId}
              controls
              preload="metadata"
              src={asset.fullUrl || asset.url}
              poster={asset.thumbUrl}
              onClick={(e) => e.stopPropagation()}
              className={`${compact ? 'w-28 h-20' : 'w-36 h-24'} rounded-xl object-cover border border-[var(--color-line)] bg-black`}
            />
          )
        })}
      </div>

      {!onInspectPhoto && localViewerIdx !== null && localPhotoItems.length > 0 && (
        <PhotoViewer
          isOpen
          photos={localPhotoItems}
          initialIndex={localViewerIdx}
          onClose={() => setLocalViewerIdx(null)}
        />
      )}
    </>
  )
}
