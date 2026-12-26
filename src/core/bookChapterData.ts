import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type { ChapterFrozenV4, ChapterPhoto } from '../data/types'
import { isChapterFrozenV4 } from './freezeV4'
import {
  assembleV4BookFromFrozen,
  assembleV4BookFromLive,
  buildV4DailyEntriesForPrint,
} from './bookV4'
import { ChapterRepository } from '../data/repositories'
import { getCharacter } from '../characters/registry'
import { loadAppSettings } from './settings'
import type { AssembledBook, ChapterDailyEntry, ChapterExportPayload } from './bookTypes'

export type {
  AssembledBook,
  ChapterDailyEntry,
  ChapterExportPayload,
  DailyEntryDayLineItem,
  DailyEntryPart,
  DailyEntryQuestion,
  DailyEntrySection,
  DailyEntrySession,
  DailyEntrySubQuestion,
} from './bookTypes'
export type { ChapterFrozenV4, ChapterPhoto }

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }
  const buf = await blob.arrayBuffer()
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`
}

async function assetUrlToSvgText(url: string | undefined): Promise<string | undefined> {
  if (!url) return undefined
  if (url.startsWith('<svg')) return url
  if (url.startsWith('data:image/svg+xml')) {
    const idx = url.indexOf(',')
    if (idx >= 0) {
      const payload = url.slice(idx + 1)
      return url.includes(';base64,') ? atob(payload) : decodeURIComponent(payload)
    }
  }
  if (typeof fetch !== 'function') return undefined
  try {
    const res = await fetch(url)
    if (!res.ok) return undefined
    const text = await res.text()
    return text.includes('<svg') ? text : undefined
  } catch {
    return undefined
  }
}

async function assetUrlToDataUrl(url: string | undefined): Promise<string | undefined> {
  if (!url) return undefined
  if (url.startsWith('data:')) return url
  if (typeof fetch !== 'function') return url
  try {
    const res = await fetch(url)
    if (!res.ok) return url
    const blob = await res.blob()
    return await blobToDataUrl(blob)
  } catch {
    return url
  }
}

/**
 * Loads everything required to render or export a v3/v4 chapter's Storybook and Daily Forms.
 */
export async function loadChapterExportPayload(
  chapterId: string,
  db: TrinqleDB = defaultDb
): Promise<ChapterExportPayload> {
  const chapterRepo = new ChapterRepository(db)
  const chapter = await chapterRepo.getChapterById(chapterId)
  if (!chapter) {
    throw new Error(`Chapter ${chapterId} not found`)
  }

  const [settings, frozenRaw, photos] = await Promise.all([
    loadAppSettings(db),
    db.chapterFrozen.get(chapterId),
    chapterRepo.getChapterPhotos(chapterId),
  ])

  const photoDataUrls: Record<string, string> = {}
  for (const ph of photos) {
    if (ph.deletedAt) continue
    try {
      photoDataUrls[ph.id] = await blobToDataUrl(ph.blob)
    } catch {
      // Ignore unreadable blob in test environment
    }
  }

  let assembled: AssembledBook
  let dailyEntries: ChapterDailyEntry[]
  let resolvedFrozen: ChapterFrozenV4 | undefined

  if (isChapterFrozenV4(frozenRaw)) {
    resolvedFrozen = frozenRaw
    for (const ref of frozenRaw.mediaRefs) {
      if (ref.dataUrl || ref.thumbDataUrl) {
        photoDataUrls[ref.id] = (ref.dataUrl || ref.thumbDataUrl)!
      }
    }
    assembled = assembleV4BookFromFrozen(frozenRaw, photos, {
      timeFormat: settings.timeFormat,
    })
    dailyEntries = buildV4DailyEntriesForPrint({
      frozen: frozenRaw,
      dateFormat: settings.dateFormat,
      timeFormat: settings.timeFormat,
    })
  } else {
    const live = await assembleV4BookFromLive(chapterId, { db })
    for (const ref of live.frozenDraft.mediaRefs) {
      if (ref.dataUrl || ref.thumbDataUrl) {
        photoDataUrls[ref.id] = (ref.dataUrl || ref.thumbDataUrl)!
      }
    }
    assembled = live.assembled
    resolvedFrozen = live.frozenDraft
    dailyEntries = buildV4DailyEntriesForPrint({
      frozen: live.frozenDraft,
      dateFormat: settings.dateFormat,
      timeFormat: settings.timeFormat,
    })
  }

  const assetUrlCache = new Map<string, Promise<string | undefined>>()
  const cachedAssetDataUrl = (url: string | undefined) => {
    if (!url) return Promise.resolve(undefined)
    let p = assetUrlCache.get(url)
    if (!p) {
      p = assetUrlToDataUrl(url)
      assetUrlCache.set(url, p)
    }
    return p
  }
  await Promise.all(
    dailyEntries.map(async (entry) => {
      const [stickerData, faceData] = await Promise.all([
        cachedAssetDataUrl(entry.stickerUrl),
        cachedAssetDataUrl(entry.ratingFaceUrl),
      ])
      if (stickerData) entry.stickerUrl = stickerData
      if (faceData) entry.ratingFaceUrl = faceData
    })
  )

  const charMeta = getCharacter(assembled.characterId)
  const [characterSvgText, characterSideSvgText] = await Promise.all([
    assetUrlToSvgText(charMeta.svg),
    charMeta.sideSvg && charMeta.sideSvg !== charMeta.svg
      ? assetUrlToSvgText(charMeta.sideSvg)
      : Promise.resolve(undefined),
  ])

  return {
    chapter,
    frozen: resolvedFrozen,
    photos,
    assembled,
    photoDataUrls,
    characterSvgText,
    characterSideSvgText: characterSideSvgText || characterSvgText,
    dailyEntries,
  }
}
