import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type { Chapter, ChapterFrozen, ChapterPhoto, Cycle, Day, Sticker } from '../data/types'
import { readChapterFrozen } from './freeze'
import { generateUUIDv7 } from './ids'
import { createZipArchive, iterateZipArchiveAsync } from './zip'

export type LegacyImportConflictMode = 'skip' | 'overwrite' | 'copy'

export interface LegacyChapterBundle {
  chapter: Chapter
  frozen?: ChapterFrozen
  days: Day[]
  chapterPhotos: ChapterPhoto[]
  stickers: Sticker[]
  cycles: Cycle[]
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
      throw new Error('Legacy chapter archive is missing chapter startDate.')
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
      legacy: true,
      themeId: rawCh.themeId || 'cutesy-light',
      bookThemeId: rawCh.bookThemeId,
      characterId: rawCh.characterId || 'white-cat',
      backCoverText: rawCh.backCoverText,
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
        schemaVersion: 3,
        rendererVersion: 1,
        ...frozenObj,
      }) as ChapterFrozen
    }

    const rawDays = (jsonByName.get('days.json') ?? jsonByName.get('data/days.json')) as
      | Day[]
      | undefined
    const days: Day[] = Array.isArray(rawDays)
      ? rawDays.map((d) => ({ ...d, chapterId }))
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

    return [
      {
        chapter,
        frozen,
        days,
        chapterPhotos,
        stickers: Array.isArray(rawStickers) ? rawStickers : [],
        cycles: Array.isArray(rawCycles) ? rawCycles : [],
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

  await db.runBypassingClosedGuard(async () => {
    await db.transaction(
      'rw',
      [db.chapters, db.chapterFrozen, db.chapterPhotos, db.days, db.stickers, db.cycles],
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

          const chapterRecord: Chapter = {
            ...bundle.chapter,
            id: targetChapterId,
            title: targetTitle,
            status: 'closed',
            legacy: true,
          }
          await db.chapters.put(chapterRecord)

          if (bundle.frozen) {
            await db.chapterFrozen.put({
              ...bundle.frozen,
              chapterId: targetChapterId,
            })
          }

          if (bundle.chapterPhotos.length > 0) {
            const oldPhotos = await db.chapterPhotos.where('chapterId').equals(targetChapterId).toArray()
            if (oldPhotos.length > 0 && conflictMode === 'overwrite') {
              await db.chapterPhotos.bulkDelete(oldPhotos.map((p) => p.id))
            }
            for (const p of bundle.chapterPhotos) {
              await db.chapterPhotos.put({
                ...p,
                id: conflictMode === 'copy' ? generateUUIDv7() : p.id,
                chapterId: targetChapterId,
              })
              result.importedPhotos++
            }
          }

          if (conflictMode !== 'copy') {
            for (const d of bundle.days) {
              await db.days.put({ ...d, chapterId: targetChapterId })
              result.importedDays++
            }
          } else {
            // In 'copy' mode preserve days referenced only if missing so we don't clobber existing
            for (const d of bundle.days) {
              const exDay = await db.days.get(d.date)
              if (!exDay) {
                await db.days.put({ ...d, chapterId: targetChapterId })
                result.importedDays++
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
