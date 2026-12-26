import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Answer,
  BookPick,
  Capture,
  Chapter,
  ChapterFrozen,
  ChapterFrozenV4,
  ChapterPhoto,
  Cycle,
  Day,
  Entry,
  EntryLink,
  FactRow,
  Insight,
  Item,
  Jar,
  Library,
  MediaAnswerValue,
  MediaRecord,
  Qubit,
  Span,
  Sticker,
  Trinket,
} from '../data/types'
import { readChapterFrozen } from './freeze'
import { isChapterFrozenV4 } from './freezeV4'
import { generateUUIDv7 } from './ids'
import { getDefaultMediaFileAdapter } from './media'
import { FactsRepository } from '../data/repositories/FactsRepository'
import { SearchIndexRepository } from '../data/repositories/SearchIndexRepository'
import { createZipArchive, iterateZipArchiveAsync } from './zip'

export type LegacyImportConflictMode = 'skip' | 'overwrite' | 'copy'

export interface LegacyChapterBundle {
  chapter: Chapter
  frozen?: ChapterFrozen
  days: Day[]
  entries?: Entry[]
  answers?: Answer[]
  entryLinks?: EntryLink[]
  spans?: Span[]
  captures?: Capture[]
  facts?: FactRow[]
  bookPicks?: BookPick[]
  insights?: Insight[]
  studioSnapshot?: ChapterFrozenV4['studioSnapshot']
  mediaEntries?: Array<{ record: MediaRecord; blob?: Blob; thumbBlob?: Blob }>
  chapterPhotos: ChapterPhoto[]
  stickers: Sticker[]
  cycles: Cycle[]
  formatVersion?: number
}

export interface LegacyZipInspection {
  bundles: LegacyChapterBundle[]
  conflicts: Array<{
    incomingId: string
    existingId: string
    title: string
    startDate: string
  }>
}

export interface LegacyZipImportResult {
  importedChapters: number
  overwrittenChapters: number
  copiedChapters: number
  skippedChapters: number
  importedDays: number
  importedPhotos: number
}

function guessPhotoMime(path: string): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  return 'image/jpeg'
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',')
  const mimeMatch = header?.match(/data:([^;]+)/)
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg'
  if (!b64 || typeof atob !== 'function') {
    return new Blob([], { type: mime })
  }
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes.buffer], { type: mime })
}

async function parseLegacyChapterZip(zipBytes: Uint8Array): Promise<LegacyChapterBundle[]> {
  let manifestRaw: Record<string, unknown> | null = null
  let singleChapterRaw: Record<string, unknown> | null = null
  let singleFrozenRaw: Record<string, unknown> | null = null
  const jsonByName = new Map<string, unknown>()
  const blobByName = new Map<string, Blob>()

  await iterateZipArchiveAsync(zipBytes, async (entry) => {
    const cleanName = entry.name.replace(/^\/+/, '')
    if (cleanName.endsWith('.json')) {
      try {
        const parsed = JSON.parse(entry.text()) as unknown
        jsonByName.set(cleanName, parsed)
        if (cleanName === 'manifest.json' && parsed && typeof parsed === 'object') {
          manifestRaw = parsed as Record<string, unknown>
        } else if (cleanName === 'chapter.json' && parsed && typeof parsed === 'object') {
          singleChapterRaw = parsed as Record<string, unknown>
        } else if (
          (cleanName === 'chapterFrozen.json' || cleanName === 'frozen.json') &&
          parsed &&
          typeof parsed === 'object'
        ) {
          singleFrozenRaw = parsed as Record<string, unknown>
        }
      } catch {
        throw new Error(`Invalid JSON in ${cleanName}`)
      }
      return
    }

    if (cleanName.startsWith('photos/') || cleanName.startsWith('media/')) {
      const copy = new Uint8Array(entry.content.byteLength)
      copy.set(entry.content)
      blobByName.set(cleanName, new Blob([copy.buffer], { type: guessPhotoMime(cleanName) }))
    }
  })

  // Case A: Single exported chapter ZIP (chapter.json / chapterFrozen.json + manifest.json)
  if (singleChapterRaw || singleFrozenRaw) {
    const rawCh = (singleChapterRaw ?? {}) as Partial<Chapter>
    const rawFrozenObj = (singleFrozenRaw ?? {}) as Record<string, unknown>
    const manifestVersion = Number((manifestRaw as Record<string, unknown> | null)?.formatVersion ?? 0)
    const isV3Archive =
      manifestVersion === 3 || Number(rawFrozenObj.schemaVersion) === 4
    const chapterId =
      rawCh.id ||
      (typeof rawFrozenObj.chapterId === 'string' ? rawFrozenObj.chapterId : '') ||
      generateUUIDv7()
    const startDate =
      rawCh.startDate ||
      (typeof rawFrozenObj.startDate === 'string' ? rawFrozenObj.startDate : '')
    const endDate =
      rawCh.endDate ||
      rawCh.plannedEndDate ||
      (typeof rawFrozenObj.endDate === 'string' ? rawFrozenObj.endDate : '') ||
      startDate

    if (!startDate) {
      throw new Error('Chapter archive is missing chapter startDate.')
    }

    const now = Date.now()
    const chapter: Chapter = {
      id: chapterId,
      title: rawCh.title || (typeof rawFrozenObj.title === 'string' ? rawFrozenObj.title : 'Imported Chapter'),
      summary: rawCh.summary || (typeof rawFrozenObj.summary === 'string' ? rawFrozenObj.summary : undefined),
      startDate,
      plannedEndDate: rawCh.plannedEndDate || endDate,
      endDate,
      status: 'closed',
      legacy: isV3Archive ? Boolean(rawCh.legacy) : true,
      themeId: rawCh.themeId || 'cutesy-light',
      bookThemeId: rawCh.bookThemeId,
      characterId: rawCh.characterId || 'white-cat',
      backCoverText: rawCh.backCoverText,
      bookPageList: rawCh.bookPageList,
      openingQuote: rawCh.openingQuote,
      closingQuote: rawCh.closingQuote,
      closedAt: rawCh.closedAt ?? now,
      createdAt: rawCh.createdAt ?? now,
      updatedAt: rawCh.updatedAt ?? now,
    }

    let frozen: ChapterFrozen | undefined
    if (singleFrozenRaw) {
      const frozenObj = singleFrozenRaw as Record<string, unknown>
      const read = readChapterFrozen({ ...frozenObj, chapterId })
      frozen = (read ?? {
        chapterId,
        schemaVersion: isV3Archive ? 4 : 3,
        rendererVersion: isV3Archive ? 2 : 1,
        ...frozenObj,
      }) as ChapterFrozen
    }

    const rawDays = (jsonByName.get('days.json') ?? jsonByName.get('data/days.json')) as
      | Day[]
      | undefined
    const frozenV4 = isChapterFrozenV4(frozen) ? frozen : undefined
    const days: Day[] = Array.isArray(rawDays)
      ? rawDays.filter((d) => !d.practice).map((d) => ({ ...d, chapterId }))
      : frozenV4
        ? frozenV4.days.filter((d) => !d.practice).map((d) => ({ ...d, chapterId }))
        : []

    const rawPhotos = (jsonByName.get('chapterPhotos.json') ??
      jsonByName.get('photos.json') ??
      jsonByName.get('data/chapterPhotos.json')) as Array<Record<string, unknown>> | undefined
    const chapterPhotos: ChapterPhoto[] = Array.isArray(rawPhotos)
      ? rawPhotos
          .map((p, idx) => {
            const pathKey = typeof p.path === 'string' ? p.path.replace(/^\/+/, '') : ''
            const blob =
              (pathKey ? blobByName.get(pathKey) : undefined) ??
              blobByName.get(`photos/${String(p.id ?? idx)}`) ??
              (typeof p.dataUrl === 'string' ? dataUrlToBlob(p.dataUrl) : undefined) ??
              (p.blob instanceof Blob ? p.blob : undefined)
            if (!blob) return null
            return {
              id: typeof p.id === 'string' ? p.id : generateUUIDv7(now + idx),
              chapterId,
              blob,
              order: typeof p.order === 'number' ? p.order : idx + 1,
              caption: typeof p.caption === 'string' ? p.caption : undefined,
              isCover: Boolean(p.isCover),
              createdAt: typeof p.createdAt === 'number' ? p.createdAt : now,
              updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : now,
            } as ChapterPhoto
          })
          .filter((x): x is ChapterPhoto => x !== null)
      : []

    const rawStickers = (jsonByName.get('stickers.json') ??
      jsonByName.get('data/stickers.json')) as Sticker[] | undefined
    const rawCycles = (jsonByName.get('cycles.json') ??
      jsonByName.get('data/cycles.json')) as Cycle[] | undefined

    const rawEntries = (jsonByName.get('entries.json') as Entry[] | undefined) ?? frozenV4?.entries
    const rawAnswers = (jsonByName.get('answers.json') as Answer[] | undefined) ?? frozenV4?.answers
    const rawLinks =
      (jsonByName.get('entryLinks.json') as EntryLink[] | undefined) ?? frozenV4?.entryLinks
    const rawSpans = (jsonByName.get('spans.json') as Span[] | undefined) ?? frozenV4?.spans
    const rawCaptures =
      (jsonByName.get('captures.json') as Capture[] | undefined) ?? frozenV4?.captures
    const rawFacts = (jsonByName.get('facts.json') as FactRow[] | undefined) ?? frozenV4?.facts

    const rawPicks = jsonByName.get('bookPicks.json') as BookPick[] | undefined
    const rawInsights = (jsonByName.get('insights.json') as Insight[] | undefined) ?? frozenV4?.insights
    const rawStudioSnapshot =
      (jsonByName.get('studioSnapshot.json') as ChapterFrozenV4['studioSnapshot'] | undefined) ??
      frozenV4?.studioSnapshot
    const rawMediaList = jsonByName.get('media.json') as
      | Array<MediaRecord & { zipPath?: string; thumbZipPath?: string }>
      | undefined
    const mediaEntries = Array.isArray(rawMediaList)
      ? rawMediaList.map((m) => {
          const zPath = typeof m.zipPath === 'string' ? m.zipPath.replace(/^\/+/, '') : ''
          const tPath = typeof m.thumbZipPath === 'string' ? m.thumbZipPath.replace(/^\/+/, '') : ''
          const { zipPath: _z, thumbZipPath: _tz, ...rec } = m
          return {
            record: rec as MediaRecord,
            blob: zPath ? blobByName.get(zPath) : undefined,
            thumbBlob: tPath ? blobByName.get(tPath) : undefined,
          }
        })
      : undefined

    return [
      {
        chapter,
        frozen,
        days,
        entries: Array.isArray(rawEntries) ? rawEntries : undefined,
        answers: Array.isArray(rawAnswers) ? rawAnswers : undefined,
        entryLinks: Array.isArray(rawLinks) ? rawLinks : undefined,
        spans: Array.isArray(rawSpans) ? rawSpans : undefined,
        captures: Array.isArray(rawCaptures) ? rawCaptures : undefined,
        facts: Array.isArray(rawFacts) ? rawFacts : undefined,
        bookPicks: Array.isArray(rawPicks) ? rawPicks : undefined,
        insights: Array.isArray(rawInsights) ? rawInsights : undefined,
        studioSnapshot: rawStudioSnapshot,
        mediaEntries,
        chapterPhotos,
        stickers: Array.isArray(rawStickers) ? rawStickers : [],
        cycles: Array.isArray(rawCycles) ? rawCycles : [],
        formatVersion: isV3Archive ? 3 : manifestVersion || 2,
      },
    ]
  }

  // Case B: Full v2 archive / data/*.json tables (formatVersion 1..2)
  const rawChapters = (jsonByName.get('data/chapters.json') ??
    jsonByName.get('chapters.json')) as Chapter[] | undefined
  if (!Array.isArray(rawChapters) || rawChapters.length === 0) {
    const fmt = (manifestRaw as Record<string, unknown> | null)?.formatVersion
    if (Number(fmt) === 5) {
      throw new Error('This is a Backup v5 archive. Restore it from Settings -> Backup & Restore.')
    }
    throw new Error('Archive does not contain any recognizable v2 chapter data.')
  }

  const rawFrozenList = ((jsonByName.get('data/chapterFrozen.json') ??
    jsonByName.get('chapterFrozen.json')) as Array<Record<string, unknown>> | undefined) ?? []
  const rawDays = ((jsonByName.get('data/days.json') ?? jsonByName.get('days.json')) as Day[] | undefined) ?? []
  const rawPhotos = ((jsonByName.get('data/chapterPhotos.json') ??
    jsonByName.get('chapterPhotos.json')) as Array<Record<string, unknown>> | undefined) ?? []
  const rawStickers = ((jsonByName.get('data/stickers.json') ??
    jsonByName.get('stickers.json')) as Sticker[] | undefined) ?? []
  const rawCycles = ((jsonByName.get('data/cycles.json') ??
    jsonByName.get('cycles.json')) as Cycle[] | undefined) ?? []

  const closedOnly = rawChapters.filter((ch) => !ch.deletedAt && ch.status === 'closed')
  if (closedOnly.length === 0) {
    throw new Error('No closed chapters found inside this archive.')
  }

  return closedOnly.map((ch) => {
    const end = ch.endDate || ch.plannedEndDate
    const frozenRaw = rawFrozenList.find((f) => f.chapterId === ch.id)
    const chPhotos: ChapterPhoto[] = rawPhotos
      .filter((p) => p.chapterId === ch.id)
      .map((p, idx) => {
        const pathKey = typeof p.path === 'string' ? p.path.replace(/^\/+/, '') : ''
        const blob =
          (pathKey ? blobByName.get(pathKey) : undefined) ??
          (typeof p.dataUrl === 'string' ? dataUrlToBlob(p.dataUrl) : undefined)
        if (!blob) return null
        return {
          id: typeof p.id === 'string' ? p.id : generateUUIDv7(),
          chapterId: ch.id,
          blob,
          order: typeof p.order === 'number' ? p.order : idx + 1,
          caption: typeof p.caption === 'string' ? p.caption : undefined,
          isCover: Boolean(p.isCover),
          createdAt: typeof p.createdAt === 'number' ? p.createdAt : ch.createdAt,
          updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : ch.updatedAt,
        } as ChapterPhoto
      })
      .filter((x): x is ChapterPhoto => x !== null)

    return {
      chapter: {
        ...ch,
        status: 'closed',
        legacy: true,
        endDate: end,
      },
      frozen: frozenRaw
        ? (readChapterFrozen(frozenRaw) as unknown as ChapterFrozen)
        : undefined,
      days: rawDays.filter((d) => d.date >= ch.startDate && d.date <= end),
      chapterPhotos: chPhotos,
      stickers: rawStickers,
      cycles: rawCycles.filter((c) => c.startDate <= end && (!c.endDate || c.endDate >= ch.startDate)),
    }
  })
}

export async function inspectLegacyChapterZip(
  zipBytes: Uint8Array,
  db: TrinqleDB = defaultDb
): Promise<LegacyZipInspection> {
  const bundles = await parseLegacyChapterZip(zipBytes)
  const existingChapters = await db.chapters.filter((c) => !c.deletedAt).toArray()

  const conflicts: LegacyZipInspection['conflicts'] = []
  for (const b of bundles) {
    const match = existingChapters.find(
      (ex) =>
        ex.id === b.chapter.id ||
        (ex.startDate === b.chapter.startDate &&
          (ex.title || '').trim().toLowerCase() === (b.chapter.title || '').trim().toLowerCase())
    )
    if (match) {
      conflicts.push({
        incomingId: b.chapter.id,
        existingId: match.id,
        title: b.chapter.title || 'Untitled Chapter',
        startDate: b.chapter.startDate,
      })
    }
  }

  return { bundles, conflicts }
}

export async function importLegacyChapterZip(
  zipBytes: Uint8Array,
  conflictMode: LegacyImportConflictMode = 'skip',
  db: TrinqleDB = defaultDb
): Promise<LegacyZipImportResult> {
  const inspection = await inspectLegacyChapterZip(zipBytes, db)
  const existingChapters = await db.chapters.filter((c) => !c.deletedAt).toArray()

  const result: LegacyZipImportResult = {
    importedChapters: 0,
    overwrittenChapters: 0,
    copiedChapters: 0,
    skippedChapters: 0,
    importedDays: 0,
    importedPhotos: 0,
  }

  const preservedFactDates = new Set<string>()
  const datesToRebuild = new Set<string>()

  const adapter = getDefaultMediaFileAdapter()

  for (const bundle of inspection.bundles) {
    if (bundle.mediaEntries && bundle.mediaEntries.length > 0 && conflictMode !== 'skip') {
      for (const item of bundle.mediaEntries) {
        if (conflictMode === 'copy') continue
        if (item.blob && item.record.path) {
          await adapter.writeFile(item.record.path, item.blob).catch(() => {})
        }
        if (item.thumbBlob && item.record.thumbPath) {
          await adapter.writeFile(item.record.thumbPath, item.thumbBlob).catch(() => {})
        }
      }
    }
  }

  await db.runBypassingClosedGuard(async () => {
    await db.transaction(
      'rw',
      [
        db.chapters,
        db.chapterFrozen,
        db.chapterPhotos,
        db.days,
        db.entries,
        db.answers,
        db.entryLinks,
        db.spans,
        db.captures,
        db.facts,
        db.stickers,
        db.cycles,
        db.media,
        db.bookPicks,
        db.insights,
        db.libraries,
        db.items,
        db.jars,
        db.trinkets,
        db.qubits,
      ],
      async () => {
        for (const bundle of inspection.bundles) {
          const existing = existingChapters.find(
            (ex) =>
              ex.id === bundle.chapter.id ||
              (ex.startDate === bundle.chapter.startDate &&
                (ex.title || '').trim().toLowerCase() ===
                  (bundle.chapter.title || '').trim().toLowerCase())
          )

          let targetChapterId = bundle.chapter.id
          let targetTitle = bundle.chapter.title

          if (existing) {
            if (conflictMode === 'skip') {
              result.skippedChapters++
              continue
            }
            if (conflictMode === 'overwrite') {
              targetChapterId = existing.id
              result.overwrittenChapters++
            } else {
              // 'copy'
              targetChapterId = generateUUIDv7()
              targetTitle = bundle.chapter.title ? `${bundle.chapter.title} (Copy)` : 'Imported Chapter (Copy)'
              result.copiedChapters++
            }
          } else {
            result.importedChapters++
          }

          const isV3Bundle = bundle.formatVersion === 3 || isChapterFrozenV4(bundle.frozen)
          const chapterRecord: Chapter = {
            ...bundle.chapter,
            id: targetChapterId,
            title: targetTitle,
            status: 'closed',
            imported: true,
            legacy: isV3Bundle ? Boolean(bundle.chapter.legacy) : true,
          }
          await db.chapters.put(chapterRecord)

          // Import missing Studio schema records from v3 bundle safely without overwriting local active edits
          if (bundle.studioSnapshot) {
            const snap = bundle.studioSnapshot
            for (const lib of snap.libraries as Library[]) {
              if (!(await db.libraries.get(lib.id))) await db.libraries.put(lib)
            }
            for (const it of snap.items as Item[]) {
              if (!(await db.items.get(it.id))) await db.items.put(it)
            }
            for (const jar of snap.jars as Jar[]) {
              if (!(await db.jars.get(jar.id))) await db.jars.put(jar)
            }
            for (const tr of snap.trinkets as Trinket[]) {
              if (!(await db.trinkets.get(tr.id))) await db.trinkets.put(tr)
            }
            for (const q of snap.qubits as Qubit[]) {
              if (!(await db.qubits.get(q.id))) await db.qubits.put(q)
            }
          }

          const photoIdMap = new Map<string, string>()
          if (bundle.chapterPhotos.length > 0) {
            const oldPhotos = await db.chapterPhotos.where('chapterId').equals(targetChapterId).toArray()
            if (oldPhotos.length > 0 && conflictMode === 'overwrite') {
              await db.chapterPhotos.bulkDelete(oldPhotos.map((p) => p.id))
            }
            for (const p of bundle.chapterPhotos) {
              const nextPhotoId = conflictMode === 'copy' ? generateUUIDv7() : p.id
              photoIdMap.set(p.id, nextPhotoId)
              await db.chapterPhotos.put({
                ...p,
                id: nextPhotoId,
                chapterId: targetChapterId,
              })
              result.importedPhotos++
            }
          }

          if (conflictMode !== 'copy') {
            if (bundle.frozen) {
              await db.chapterFrozen.put({
                ...bundle.frozen,
                chapterId: targetChapterId,
              })
            }
            if (bundle.mediaEntries?.length) {
              for (const me of bundle.mediaEntries) {
                if (!(await db.media.get(me.record.id))) {
                  await db.media.put(me.record)
                }
              }
            }
            if (bundle.bookPicks?.length) {
              for (const bp of bundle.bookPicks) {
                await db.bookPicks.put({ ...bp, chapterId: targetChapterId })
              }
            }
            if (bundle.insights?.length) {
              for (const ins of bundle.insights) {
                if (!(await db.insights.get(ins.id))) {
                  await db.insights.put(ins)
                }
              }
            }
            for (const d of bundle.days) {
              if (d.practice) continue
              await db.days.put({ ...d, chapterId: targetChapterId })
              result.importedDays++
            }
            if (isV3Bundle) {
              if (bundle.entries?.length) await db.entries.bulkPut(bundle.entries)
              if (bundle.answers?.length) await db.answers.bulkPut(bundle.answers)
              if (bundle.entryLinks?.length) await db.entryLinks.bulkPut(bundle.entryLinks)
              if (bundle.spans?.length) await db.spans.bulkPut(bundle.spans)
              if (bundle.captures?.length) await db.captures.bulkPut(bundle.captures)
              if (bundle.facts?.length) {
                const factRows = bundle.facts.map((f) => ({ ...f, chapterId: targetChapterId }))
                await db.facts.bulkPut(factRows)
                for (const f of factRows) preservedFactDates.add(f.date)
              }
            }
            for (const d of bundle.days) {
              if (!d.practice && !preservedFactDates.has(d.date)) {
                datesToRebuild.add(d.date)
              }
            }
          } else {
            // 'copy' mode: remap cloned record IDs cleanly so copied chapter renders & searches without colliding
            const entryIdMap = new Map<string, string>()
            const answerIdMap = new Map<string, string>()
            const captureIdMap = new Map<string, string>()
            const mediaIdMap = new Map<string, string>()

            if (bundle.mediaEntries?.length) {
              for (const me of bundle.mediaEntries) {
                const newMediaId = generateUUIDv7()
                mediaIdMap.set(me.record.id, newMediaId)
                const ext = me.record.path.split('.').pop() || 'bin'
                const newPath = `media/${newMediaId}.${ext}`
                const newThumbPath = me.record.thumbPath ? `media/${newMediaId}_thumb.jpg` : undefined
                if (me.blob) await adapter.writeFile(newPath, me.blob).catch(() => {})
                if (me.thumbBlob && newThumbPath) {
                  await adapter.writeFile(newThumbPath, me.thumbBlob).catch(() => {})
                }
                await db.media.put({
                  ...me.record,
                  id: newMediaId,
                  path: newPath,
                  ...(newThumbPath ? { thumbPath: newThumbPath } : {}),
                })
              }
            }

            if (isV3Bundle) {
              for (const e of bundle.entries ?? []) {
                entryIdMap.set(e.id, generateUUIDv7())
              }
              for (const a of bundle.answers ?? []) {
                answerIdMap.set(a.id, generateUUIDv7())
              }
              for (const c of bundle.captures ?? []) {
                captureIdMap.set(c.id, generateUUIDv7())
              }

              const clonedEntries: Entry[] = (bundle.entries ?? []).map((e) => ({
                ...e,
                id: entryIdMap.get(e.id)!,
                ...(e.parentEntryId && entryIdMap.has(e.parentEntryId)
                  ? { parentEntryId: entryIdMap.get(e.parentEntryId) }
                  : {}),
              }))
              const clonedAnswers: Answer[] = (bundle.answers ?? []).map((a) => {
                let nextVal = a.value
                if (nextVal && typeof nextVal === 'object' && 'mediaIds' in nextVal) {
                  const mv = nextVal as MediaAnswerValue
                  nextVal = {
                    mediaIds: (mv.mediaIds ?? []).map((mid) => mediaIdMap.get(mid) ?? mid),
                  }
                }
                return {
                  ...a,
                  id: answerIdMap.get(a.id)!,
                  entryId: entryIdMap.get(a.entryId) ?? a.entryId,
                  value: nextVal,
                }
              })
              const clonedLinks: EntryLink[] = (bundle.entryLinks ?? []).map((l) => ({
                ...l,
                id: generateUUIDv7(),
                fromEntryId: entryIdMap.get(l.fromEntryId) ?? l.fromEntryId,
                toEntryId: entryIdMap.get(l.toEntryId) ?? l.toEntryId,
              }))
              const clonedCaptures: Capture[] = (bundle.captures ?? []).map((c) => ({
                ...c,
                id: captureIdMap.get(c.id)!,
                ...(c.mediaId && mediaIdMap.has(c.mediaId) ? { mediaId: mediaIdMap.get(c.mediaId) } : {}),
              }))
              const clonedSpans: Span[] = (bundle.spans ?? []).map((sp) => ({
                ...sp,
                id: generateUUIDv7(),
                sourceId:
                  sp.sourceType === 'answer'
                    ? (answerIdMap.get(sp.sourceId) ?? sp.sourceId)
                    : sp.sourceType === 'entryLabel'
                      ? (entryIdMap.get(sp.sourceId) ?? sp.sourceId)
                      : sp.sourceType === 'capture' || sp.sourceType === 'captureTranscript'
                        ? (captureIdMap.get(sp.sourceId) ?? sp.sourceId)
                        : sp.sourceId,
              }))

              for (const e of clonedEntries) {
                if (!(await db.entries.get(e.id))) await db.entries.put(e)
              }
              for (const a of clonedAnswers) {
                if (!(await db.answers.get(a.id))) await db.answers.put(a)
              }
              for (const l of clonedLinks) {
                if (!(await db.entryLinks.get(l.id))) await db.entryLinks.put(l)
              }
              for (const sp of clonedSpans) {
                if (!(await db.spans.get(sp.id))) await db.spans.put(sp)
              }
              for (const c of clonedCaptures) {
                if (!(await db.captures.get(c.id))) await db.captures.put(c)
              }

              if (bundle.bookPicks?.length) {
                for (const bp of bundle.bookPicks) {
                  let nextRef = bp.ref
                  if (bp.type === 'moment' && typeof bp.ref === 'string') {
                    nextRef = entryIdMap.get(bp.ref) ?? bp.ref
                  } else if (bp.type === 'tagged_passage' && typeof bp.ref === 'string') {
                    nextRef = bp.ref
                  } else if (bp.type === 'photo' && typeof bp.ref === 'string') {
                    nextRef = photoIdMap.get(bp.ref) ?? mediaIdMap.get(bp.ref) ?? bp.ref
                  }
                  await db.bookPicks.put({
                    ...bp,
                    id: generateUUIDv7(),
                    chapterId: targetChapterId,
                    ref: nextRef,
                  })
                }
              }

              if (bundle.frozen && isChapterFrozenV4(bundle.frozen)) {
                await db.chapterFrozen.put({
                  ...bundle.frozen,
                  chapterId: targetChapterId,
                  title: targetTitle,
                  entries: clonedEntries,
                  answers: clonedAnswers,
                  entryLinks: clonedLinks,
                  spans: clonedSpans,
                  captures: clonedCaptures,
                })
              } else if (bundle.frozen) {
                await db.chapterFrozen.put({ ...bundle.frozen, chapterId: targetChapterId })
              }
            } else if (bundle.frozen) {
              await db.chapterFrozen.put({
                ...bundle.frozen,
                chapterId: targetChapterId,
              })
            }

            if (bundle.insights?.length) {
              for (const ins of bundle.insights) {
                if (!(await db.insights.get(ins.id))) await db.insights.put(ins)
              }
            }

            for (const d of bundle.days) {
              if (d.practice) continue
              const exDay = await db.days.get(d.date)
              if (!exDay) {
                await db.days.put({ ...d, chapterId: targetChapterId })
                result.importedDays++
                datesToRebuild.add(d.date)
              }
            }
          }

          for (const st of bundle.stickers) {
            if (!(await db.stickers.get(st.id))) {
              await db.stickers.put(st)
            }
          }
          for (const cy of bundle.cycles) {
            if (!(await db.cycles.get(cy.id))) {
              await db.cycles.put(cy)
            }
          }
        }
      }
    )
  })

  if (datesToRebuild.size > 0) {
    await new FactsRepository(db).rebuildFactsForDates(Array.from(datesToRebuild))
  }
  await new SearchIndexRepository(db).rebuildAll()

  return result
}

/**
 * Helper to create a valid synthetic v2 Chapter ZIP archive (useful for tests & QA).
 */
export function buildSyntheticLegacyChapterZip(params: {
  chapter: Partial<Chapter> & { id: string; startDate: string }
  frozen: ChapterFrozen
  days?: Day[]
  photos?: Array<{ id: string; filename: string; bytes: Uint8Array; caption?: string; isCover?: boolean }>
}): Uint8Array {
  const endDate = params.chapter.endDate || params.chapter.plannedEndDate || params.chapter.startDate
  const manifest = {
    format: 'trinqle-chapter',
    formatVersion: 2,
    exportedAt: Date.now(),
  }
  const files: Array<{ name: string; content: string | Uint8Array }> = [
    { name: 'manifest.json', content: JSON.stringify(manifest) },
    {
      name: 'chapter.json',
      content: JSON.stringify({
        status: 'closed',
        themeId: 'cutesy-light',
        characterId: 'white-cat',
        plannedEndDate: endDate,
        endDate,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        ...params.chapter,
      }),
    },
    { name: 'chapterFrozen.json', content: JSON.stringify(params.frozen) },
    { name: 'days.json', content: JSON.stringify(params.days ?? []) },
  ]

  if (params.photos && params.photos.length > 0) {
    const meta = params.photos.map((p, idx) => ({
      id: p.id,
      path: `photos/${p.filename}`,
      order: idx + 1,
      caption: p.caption,
      isCover: Boolean(p.isCover),
    }))
    files.push({ name: 'chapterPhotos.json', content: JSON.stringify(meta) })
    for (const p of params.photos) {
      files.push({ name: `photos/${p.filename}`, content: p.bytes })
    }
  }

  return createZipArchive(files)
}
