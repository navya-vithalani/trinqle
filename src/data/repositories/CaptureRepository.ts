import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  MAX_ENTRY_NESTING_DEPTH,
  type Capture,
  type CaptureLink,
  type CaptureStatus,
  type CaptureType,
  type Entry,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { reanchorRangesOnTextEdit } from '../../core/spanReanchor'
import {
  DEFAULT_APP_SETTINGS,
  formatTimeByPreference,
  loadAppSettings,
} from '../../core/settings'
import { SpanRepository } from './SpanRepository'
import { scheduleFactsRebuildForDate } from './FactsRepository'
import { scheduleSearchIndexForDate } from './SearchIndexRepository'

const TYPE_LABEL_PREFIX: Record<CaptureType, string> = {
  text: 'Text note',
  voice: 'Voice note',
  photo: 'Photo',
  video: 'Video',
}

export function formatAutoCaptureLabel(
  type: CaptureType,
  atMs: number,
  timeFormat: '12h' | '24h' = '24h'
): string {
  const dt = new Date(atMs)
  const hhmm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
  const timeText = formatTimeByPreference(hhmm, timeFormat)
  return `${TYPE_LABEL_PREFIX[type]}, ${timeText}`
}

export class CaptureRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getCaptureById(id: string): Promise<Capture | undefined> {
    const cap = await this.db.captures.get(id)
    return cap && !cap.deletedAt ? cap : undefined
  }

  async listCaptures(options: { status?: CaptureStatus | 'all'; date?: string } = {}): Promise<Capture[]> {
    const all = await this.db.captures.orderBy('at').reverse().toArray()
    return all.filter((c) => {
      if (c.deletedAt) return false
      if (options.date && c.date !== options.date) return false
      if (options.status && options.status !== 'all' && c.status !== options.status) return false
      return true
    })
  }

  async getInboxCaptures(): Promise<Capture[]> {
    return this.listCaptures({ status: 'inbox' })
  }

  async getInboxCount(): Promise<number> {
    return this.db.captures
      .where('status')
      .equals('inbox')
      .filter((c) => !c.deletedAt)
      .count()
  }

  async getLinksForCapture(captureId: string): Promise<CaptureLink[]> {
    const list = await this.db.captureLinks.where('captureId').equals(captureId).toArray()
    return list.filter((l) => !l.deletedAt).sort((a, b) => a.createdAt - b.createdAt)
  }

  async getLinksForEntry(entryId: string): Promise<CaptureLink[]> {
    const list = await this.db.captureLinks.where('entryId').equals(entryId).toArray()
    return list.filter((l) => !l.deletedAt).sort((a, b) => a.createdAt - b.createdAt)
  }

  async createCapture(params: {
    id?: string
    type: CaptureType
    text?: string
    mediaId?: string
    transcript?: string
    label?: string
    labelAuto?: boolean
    status?: CaptureStatus
    at?: number
    date?: string
  }): Promise<Capture> {
    const at = params.at ?? Date.now()
    const settings = await loadAppSettings(this.db).catch(() => null)
    const date =
      params.date ??
      logicalDateFromBoundary(new Date(at), settings?.dayStartsAt ?? '03:00')
    const trimmedLabel = params.label?.trim()
    const labelAuto = params.labelAuto ?? !trimmedLabel
    const resolvedLabel = trimmedLabel
      ? clampText(trimmedLabel, LIMITS.SHORT_TEXT)
      : formatAutoCaptureLabel(
          params.type,
          at,
          settings?.timeFormat ?? DEFAULT_APP_SETTINGS.timeFormat
        )

    const capture: Capture = {
      id: params.id || generateUUIDv7(at),
      at,
      date,
      type: params.type,
      label: resolvedLabel,
      labelAuto,
      text: params.text !== undefined ? clampText(params.text, LIMITS.LONG_TEXT) : undefined,
      mediaId: params.mediaId,
      transcript:
        params.transcript !== undefined ? clampText(params.transcript, LIMITS.LONG_TEXT) : undefined,
      status: params.status ?? 'inbox',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    await this.db.transaction(
      'rw',
      [this.db.captures, this.db.spans, this.db.libraries, this.db.items, this.db.chapters],
      async () => {
        await this.db.captures.put(capture)
        const spanRepo = new SpanRepository(this.db)
        if (capture.text) {
          await spanRepo.autoTagTextForSource({
            sourceType: 'capture',
            sourceId: capture.id,
            date: capture.date,
            text: capture.text,
          })
        }
        if (capture.transcript) {
          await spanRepo.autoTagTextForSource({
            sourceType: 'captureTranscript',
            sourceId: capture.id,
            date: capture.date,
            text: capture.transcript,
          })
        }
      }
    )
    scheduleFactsRebuildForDate(capture.date, this.db)
    scheduleSearchIndexForDate(capture.date, this.db)
    return capture
  }

  /**
   * Updates mutable metadata only (`label`, `labelAuto`, `transcript`, `status`).
   * Original `text` and `mediaId` remain strictly immutable.
   */
  async updateCapture(
    captureId: string,
    patch: Partial<Pick<Capture, 'label' | 'labelAuto' | 'transcript' | 'status'>>
  ): Promise<Capture> {
    const existing = await this.getCaptureById(captureId)
    if (!existing) throw new Error(`Capture ${captureId} not found`)

    let nextLabel = existing.label
    let nextLabelAuto = existing.labelAuto

    if (patch.label !== undefined) {
      const trimmed = patch.label.trim()
      if (trimmed) {
        nextLabel = clampText(trimmed, LIMITS.SHORT_TEXT)
        nextLabelAuto = patch.labelAuto ?? false
      } else {
        const settings = await loadAppSettings(this.db).catch(() => null)
        nextLabel = formatAutoCaptureLabel(
          existing.type,
          existing.at,
          settings?.timeFormat ?? DEFAULT_APP_SETTINGS.timeFormat
        )
        nextLabelAuto = true
      }
    } else if (patch.labelAuto !== undefined) {
      nextLabelAuto = patch.labelAuto
    }

    const updated: Capture = {
      ...existing,
      label: nextLabel,
      labelAuto: nextLabelAuto,
      transcript:
        patch.transcript !== undefined
          ? patch.transcript.trim()
            ? clampText(patch.transcript, LIMITS.LONG_TEXT)
            : undefined
          : existing.transcript,
      status: patch.status ?? existing.status,
      updatedAt: Date.now(),
    }
    await this.db.transaction(
      'rw',
      [
        this.db.captures,
        this.db.captureLinks,
        this.db.spans,
        this.db.libraries,
        this.db.items,
        this.db.chapters,
      ],
      async () => {
        await this.db.captures.put(updated)

        if (
          patch.transcript !== undefined &&
          (existing.transcript ?? '') !== (updated.transcript ?? '')
        ) {
          const spanRepo = new SpanRepository(this.db)
          const oldText = existing.transcript ?? ''
          const newText = updated.transcript ?? ''
          const existingSpans = await spanRepo.getSpansForSource('captureTranscript', updated.id, {
            includeRejected: true,
          })
          const spanRes = reanchorRangesOnTextEdit(oldText, newText, existingSpans)
          if (spanRes.shifted.length > 0) {
            await spanRepo.updateSpanPositions(spanRes.shifted)
          }
          if (spanRes.dropped.length > 0) {
            await spanRepo.softDeleteSpans(spanRes.dropped.map((d) => d.id))
          }

          const links = await this.getLinksForCapture(updated.id)
          const linkTargets = links
            .filter((l): l is CaptureLink & { range: { start: number; end: number } } =>
              Boolean(l.range)
            )
            .map((l) => ({
              id: l.id,
              start: l.range.start,
              end: l.range.end,
              quote: oldText.slice(l.range.start, l.range.end),
            }))
          if (linkTargets.length > 0) {
            const linkRes = reanchorRangesOnTextEdit(oldText, newText, linkTargets)
            const now = Date.now()
            for (const s of linkRes.shifted) {
              await this.db.captureLinks.update(s.id, {
                range: { start: s.start, end: s.end },
                updatedAt: now,
              })
            }
            for (const d of linkRes.dropped) {
              await this.db.captureLinks.update(d.id, { deletedAt: now, updatedAt: now })
            }
          }

          if (newText.trim()) {
            await spanRepo.autoTagTextForSource({
              sourceType: 'captureTranscript',
              sourceId: updated.id,
              date: updated.date,
              text: newText,
            })
          }
        }
      }
    )

    scheduleFactsRebuildForDate(updated.date, this.db)
    scheduleSearchIndexForDate(updated.date, this.db)
    return updated
  }

  /**
   * Attaches a capture to an entry via CaptureLink and marks status `'filed'`.
   */
  async attachToEntry(params: {
    captureId: string
    entryId: string
    usedAnswerId?: string
    range?: { start: number; end: number }
    markFiled?: boolean
  }): Promise<CaptureLink> {
    const [cap, entry] = await Promise.all([
      this.getCaptureById(params.captureId),
      this.db.entries.get(params.entryId),
    ])
    if (!cap) throw new Error(`Capture ${params.captureId} not found`)
    if (!entry || entry.deletedAt) throw new Error(`Entry ${params.entryId} not found`)

    const now = Date.now()
    const link: CaptureLink = {
      id: generateUUIDv7(now),
      captureId: cap.id,
      entryId: entry.id,
      date: entry.date || cap.date,
      usedAnswerId: params.usedAnswerId,
      range: params.range,
      createdAt: now,
      updatedAt: now,
    }

    await this.db.transaction(
      'rw',
      [this.db.captures, this.db.captureLinks, this.db.chapters],
      async () => {
        await this.db.captureLinks.put(link)
        if (params.markFiled !== false && cap.status !== 'filed') {
          await this.db.captures.update(cap.id, { status: 'filed', updatedAt: now })
        }
      }
    )

    scheduleFactsRebuildForDate(link.date, this.db)
    scheduleSearchIndexForDate(link.date, this.db)
    return link
  }

  /**
   * Moves top-level entries previously made from a capture under a new primary entry.
   * Any subtree whose depth would exceed MAX_ENTRY_NESTING_DEPTH (3) stays top-level.
   */
  async moveUnfiledCaptureEntriesUnderParent(
    captureId: string,
    newParentEntryId: string
  ): Promise<{ movedIds: string[]; skippedIds: string[] }> {
    const movedIds: string[] = []
    const skippedIds: string[] = []
    const now = Date.now()
    let parentDate = ''
    await this.db.transaction(
      'rw',
      [this.db.entries, this.db.captureLinks, this.db.chapters],
      async () => {
        const parent = await this.db.entries.get(newParentEntryId)
        if (!parent || parent.deletedAt) return
        parentDate = parent.date

        const links = await this.getLinksForCapture(captureId)
        const candidateEntryIds = Array.from(
          new Set(links.map((l) => l.entryId).filter((id) => id !== newParentEntryId))
        )

        const getSubtreeHeight = async (rootId: string): Promise<number> => {
          const children = await this.db.entries.where('parentEntryId').equals(rootId).toArray()
          const liveChildren = children.filter((c) => !c.deletedAt)
          if (liveChildren.length === 0) return 1
          let maxChildH = 0
          for (const ch of liveChildren) {
            maxChildH = Math.max(maxChildH, await getSubtreeHeight(ch.id))
          }
          return 1 + maxChildH
        }

        let parentDepth = 0
        let cursor: string | undefined = parent.id
        while (cursor) {
          const row: Entry | undefined = await this.db.entries.get(cursor)
          if (!row || row.deletedAt) break
          parentDepth += 1
          cursor = row.parentEntryId
        }

        for (const entId of candidateEntryIds) {
          const ent = await this.db.entries.get(entId)
          if (!ent || ent.deletedAt || ent.parentEntryId || ent.date !== parent.date) continue
          const subtreeHeight = await getSubtreeHeight(ent.id)
          if (parentDepth + subtreeHeight > MAX_ENTRY_NESTING_DEPTH) {
            skippedIds.push(ent.id)
            continue
          }
          await this.db.entries.update(ent.id, {
            parentEntryId: parent.id,
            updatedAt: now,
          })
          movedIds.push(ent.id)
        }
      }
    )

    if (movedIds.length > 0 && parentDate) {
      scheduleFactsRebuildForDate(parentDate, this.db)
      scheduleSearchIndexForDate(parentDate, this.db)
    }
    return { movedIds, skippedIds }
  }

  /**
   * Soft-deletes a CaptureLink; if its capture was 'filed' and now has zero
   * live links remaining, returns that capture to Inbox ('kept' stays 'kept').
   */
  async detachLink(linkId: string): Promise<void> {
    const existing = await this.db.captureLinks.get(linkId)
    if (!existing || existing.deletedAt) return

    const now = Date.now()
    await this.db.transaction(
      'rw',
      [this.db.captureLinks, this.db.captures, this.db.chapters],
      async () => {
        await this.db.captureLinks.update(linkId, { deletedAt: now, updatedAt: now })
        const remaining = await this.db.captureLinks
          .where('captureId')
          .equals(existing.captureId)
          .filter((l) => !l.deletedAt)
          .count()
        if (remaining === 0) {
          const cap = await this.db.captures.get(existing.captureId)
          if (cap && !cap.deletedAt && cap.status === 'filed') {
            await this.db.captures.update(cap.id, { status: 'inbox', updatedAt: now })
          }
        }
      }
    )
    scheduleFactsRebuildForDate(existing.date, this.db)
    scheduleSearchIndexForDate(existing.date, this.db)
  }

  /**
   * Soft-deletes a capture and only its captureLinks; never deletes entries made from it.
   */
  async softDeleteCapture(captureId: string): Promise<void> {
    const cap = await this.getCaptureById(captureId)
    if (!cap) return
    const now = Date.now()

    await this.db.transaction(
      'rw',
      [this.db.captures, this.db.captureLinks, this.db.spans, this.db.chapters],
      async () => {
        await this.db.captures.update(captureId, { deletedAt: now, updatedAt: now })
        const links = await this.db.captureLinks.where('captureId').equals(captureId).toArray()
        for (const l of links) {
          if (!l.deletedAt) {
            await this.db.captureLinks.update(l.id, { deletedAt: now, updatedAt: now })
          }
        }
        const capSpans = await this.db.spans
          .where('[sourceType+sourceId]')
          .anyOf([
            ['capture', captureId],
            ['captureTranscript', captureId],
          ])
          .toArray()
        for (const sp of capSpans) {
          if (!sp.deletedAt) {
            await this.db.spans.update(sp.id, { deletedAt: now, updatedAt: now })
          }
        }
      }
    )
    scheduleFactsRebuildForDate(cap.date, this.db)
    scheduleSearchIndexForDate(cap.date, this.db)
  }
}
