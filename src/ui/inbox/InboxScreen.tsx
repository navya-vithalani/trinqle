import React, { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  Camera,
  FileEdit,
  FileText,
  Inbox,
  Mic,
  Trash2,
  Video,
} from 'lucide-react'
import {
  CaptureRepository,
  DraftRepository,
  LibraryRepository,
  MediaRepository,
  SpanRepository,
  StudioRepository,
} from '../../data/repositories'
import type {
  Capture,
  CaptureStatus,
  EntryDraftPayload,
  Item,
  Jar,
  JarFormDraft,
  Library,
  MediaRecord,
  Span,
  Trinket,
} from '../../data/types'
import { TaggedText } from '../tagging/TaggedText'
import { buildRenderUnderlines } from '../tagging/tagHighlightHelper'
import { formatDateTimeForUser, formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import {
  CaptureStructuringScreen,
  type OpenEntryFromCaptureRequest,
} from './CaptureStructuringScreen'

type InboxFilterTab = 'waiting' | 'kept' | 'filed' | 'all'

interface InboxScreenProps {
  initialCaptureId?: string | null
  refreshKey?: number
  onBack: () => void
  onOpenEntry: (
    req: OpenEntryFromCaptureRequest & { resumeDraft?: EntryDraftPayload }
  ) => void
  onOpenJar?: (jarId: string, date: string) => void
  onChanged?: () => void
}

export const InboxScreen: React.FC<InboxScreenProps> = ({
  initialCaptureId = null,
  refreshKey = 0,
  onBack,
  onOpenEntry,
  onOpenJar,
  onChanged,
}) => {
  const [tab, setTab] = useState<InboxFilterTab>('waiting')
  const [timeFormat] = useSetting('timeFormat')
  const [dateFormat] = useSetting('dateFormat')
  void timeFormat
  void dateFormat
  const [activeCaptureId, setActiveCaptureId] = useState<string | null>(initialCaptureId)
  const [captures, setCaptures] = useState<Capture[]>([])
  const [entryDrafts, setEntryDrafts] = useState<EntryDraftPayload[]>([])
  const [jarDrafts, setJarDrafts] = useState<JarFormDraft[]>([])
  const [jarById, setJarById] = useState<Map<string, Jar>>(new Map())
  const [linkCounts, setLinkCounts] = useState<Map<string, number>>(new Map())
  const [mediaById, setMediaById] = useState<Map<string, MediaRecord>>(new Map())
  const [trinketById, setTrinketById] = useState<Map<string, Trinket>>(new Map())
  const [librariesById, setLibrariesById] = useState<Map<string, Library>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [spansByCaptureId, setSpansByCaptureId] = useState<Map<string, Span[]>>(new Map())

  useBackLayer(!activeCaptureId, onBack)

  useEffect(() => {
    if (initialCaptureId) setActiveCaptureId(initialCaptureId)
  }, [initialCaptureId])

  const loadInbox = useCallback(async () => {
    const capRepo = new CaptureRepository()
    const draftRepo = new DraftRepository()
    const studioRepo = new StudioRepository()
    const mediaRepo = new MediaRepository()
    const libRepo = new LibraryRepository()
    const spanRepo = new SpanRepository()

    const statusQuery: CaptureStatus | 'all' =
      tab === 'waiting' ? 'inbox' : tab

    const [capList, drafts, jDrafts, allJars, allTrinkets, allMedia, allLibs, allItems, allSpans] =
      await Promise.all([
        capRepo.listCaptures({ status: statusQuery }),
        draftRepo.listEntryDrafts({ savedOnly: true }),
        draftRepo.listJarDrafts({ savedOnly: true }),
        studioRepo.getJars(),
        studioRepo.getTrinkets(),
        mediaRepo.listAll(),
        libRepo.getAllLibraries(),
        libRepo.getAllItems(),
        spanRepo.getAllSpans(),
      ])

    setCaptures(capList)
    setEntryDrafts(drafts)
    setJarDrafts(jDrafts)
    setJarById(new Map(allJars.map((j) => [j.id, j])))
    setTrinketById(new Map(allTrinkets.map((t) => [t.id, t])))
    setMediaById(new Map(allMedia.map((m) => [m.id, m])))
    setLibrariesById(new Map(allLibs.map((l) => [l.id, l])))
    setItemsById(new Map(allItems.map((i) => [i.id, i])))
    const spByCap = new Map<string, Span[]>()
    for (const sp of allSpans) {
      if (sp.sourceType === 'capture' || sp.sourceType === 'captureTranscript') {
        const key = `${sp.sourceType}:${sp.sourceId}`
        spByCap.set(key, [...(spByCap.get(key) ?? []), sp])
      }
    }
    setSpansByCaptureId(spByCap)

    const counts = new Map<string, number>()
    for (const c of capList) {
      const links = await capRepo.getLinksForCapture(c.id)
      counts.set(c.id, links.length)
    }
    setLinkCounts(counts)
  }, [tab])

  useEffect(() => {
    void refreshKey
    void loadInbox()
  }, [loadInbox, refreshKey])

  const showDrafts = tab === 'waiting' || tab === 'all'

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex flex-col">
      {/* Sticky Top Header with Back Button */}
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)] active:scale-95"
        >
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-1.5 text-base font-bold text-[var(--color-ink)]">
          <Inbox size={16} className="text-[var(--color-accent)]" />
          <h1>Inbox</h1>
        </div>

        <div className="w-12" aria-hidden="true" />
      </header>

      <div className="flex-1 p-4 space-y-4 pb-20">
        {/* Filter Tabs */}
      <div className="grid grid-cols-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1 gap-1">
        {(
          [
            { id: 'waiting', label: 'Waiting' },
            { id: 'kept', label: 'Kept' },
            { id: 'filed', label: 'Filed' },
            { id: 'all', label: 'All' },
          ] as const
        ).map((item) => {
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(item.id)}
              className={`py-1.5 rounded-xl text-xs font-bold transition-colors ${
                active
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                  : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {/* Saved Entry & Check-in Jar Drafts */}
      {showDrafts && (entryDrafts.length > 0 || jarDrafts.length > 0) && (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
            Saved Drafts ({entryDrafts.length + jarDrafts.length})
          </p>
          {entryDrafts.map((d) => {
            const tr = trinketById.get(d.trinketId)
            const previewText =
              d.node.labelText.trim() ||
              Object.values(d.node.answers).find((v) => typeof v === 'string' && v.trim()) ||
              'Unfinished entry'
            return (
              <div
                key={d.draftId}
                className="sticker-card p-3.5 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenEntry({
                      date: d.date,
                      trinketId: d.trinketId,
                      entryId: d.entryId,
                      parentEntryId: d.parentEntryId,
                      captureAttachContext: d.captureAttachContext,
                      resumeDraft: d,
                    })
                  }
                  className="min-w-0 flex-1 text-left space-y-0.5"
                >
                  <div className="flex items-center gap-1.5">
                    <FileEdit size={13} className="text-[var(--color-accent)] shrink-0" />
                    <span className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      {tr?.title ?? 'Entry'}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-warn)]/15 border border-[var(--color-warn)]/45 text-[var(--color-warn)] shrink-0">
                      Draft
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                    {formatDateForUser(d.date)} · {String(previewText)}
                  </p>
                </button>

                <button
                  type="button"
                  data-icon-id="entry_delete"
                  aria-label="Discard entry draft"
                  onClick={async () => {
                    await new DraftRepository().deleteEntryDraft(d.draftId)
                    await loadInbox()
                    onChanged?.()
                  }}
                  className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)] shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )
          })}
          {jarDrafts.map((jd) => {
            const jar = jarById.get(jd.jarId)
            return (
              <div
                key={jd.id}
                className="sticker-card p-3.5 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => onOpenJar?.(jd.jarId, jd.date)}
                  className="min-w-0 flex-1 text-left space-y-0.5"
                >
                  <div className="flex items-center gap-1.5">
                    <FileEdit size={13} className="text-[var(--color-accent)] shrink-0" />
                    <span className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      {jar?.title ?? 'Check-in'}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-warn)]/15 border border-[var(--color-warn)]/45 text-[var(--color-warn)] shrink-0">
                      Check-in draft
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                    {formatDateForUser(jd.date)} · {jd.entries.length} card
                    {jd.entries.length === 1 ? '' : 's'}
                  </p>
                </button>

                <button
                  type="button"
                  data-icon-id="entry_delete"
                  aria-label="Discard check-in draft"
                  onClick={async () => {
                    await new DraftRepository().deleteDraft(jd.jarId, jd.date)
                    await loadInbox()
                    onChanged?.()
                  }}
                  className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)] shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Captures List */}
      <div className="space-y-2">
        {captures.length === 0 && (!showDrafts || (entryDrafts.length === 0 && jarDrafts.length === 0)) ? (
          <div className="sticker-card p-8 text-center space-y-1">
            <p className="text-xs font-bold text-[var(--color-ink)]">Nothing here right now</p>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              Use the floating button to capture a thought, voice memo, photo, or video.
            </p>
          </div>
        ) : (
          captures.map((cap) => {
            const Icon =
              cap.type === 'text'
                ? FileText
                : cap.type === 'voice'
                  ? Mic
                  : cap.type === 'photo'
                    ? Camera
                    : Video
            const media = cap.mediaId ? mediaById.get(cap.mediaId) : undefined
            const count = linkCounts.get(cap.id) ?? 0
            const snippet =
              cap.type === 'text'
                ? cap.text
                : cap.transcript ||
                  (media?.durationSec !== undefined
                    ? `${Math.round(media.durationSec)}s recording`
                    : cap.type === 'photo'
                      ? 'Photo capture'
                      : 'Video capture')

            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => setActiveCaptureId(cap.id)}
                className="w-full sticker-card p-3.5 text-left flex items-start justify-between gap-2.5 hover:border-[var(--color-accent)] active:scale-[0.99] transition-all"
              >
                <div className="w-8 h-8 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-center shrink-0">
                  <Icon size={15} className="text-[var(--color-accent)]" />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      {cap.label}
                    </span>
                    {cap.labelAuto && (
                      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]">
                        Auto
                      </span>
                    )}
                    {count > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)]">
                        {count} {count === 1 ? 'entry' : 'entries'}
                      </span>
                    )}
                  </div>

                  {snippet && (
                    <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                      {cap.type === 'text' || cap.transcript ? (
                        <TaggedText
                          text={snippet}
                          spans={buildRenderUnderlines(
                            spansByCaptureId.get(
                              `${cap.type === 'text' ? 'capture' : 'captureTranscript'}:${cap.id}`
                            ) ?? [],
                            librariesById,
                            itemsById
                          )}
                        />
                      ) : (
                        snippet
                      )}
                    </p>
                  )}

                  <p className="text-[10px] text-[var(--color-ink-soft)]/80">
                    {formatDateTimeForUser(cap.at)}
                  </p>
                </div>
              </button>
            )
          })
        )}
        </div>
      </div>

      {/* Full-size Capture Review & Structuring Popup Modal (matches JarModal height) */}
      {activeCaptureId && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Review capture"
        >
          <div className="w-full max-w-[440px] h-[92vh] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl flex flex-col overflow-hidden">
            <CaptureStructuringScreen
              captureId={activeCaptureId}
              refreshKey={refreshKey}
              onBack={() => {
                setActiveCaptureId(null)
                void loadInbox()
              }}
              onOpenEntry={(req) => onOpenEntry(req)}
              onChanged={() => {
                void loadInbox()
                onChanged?.()
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
