import type { MediaAllows } from '../../data/types'
import { processPickedPhotoFile } from './photo'
import type { CapturedPhotoResult, RecordedVideoResult } from './types'
import { CAMERA_SCREEN_VIDEO_MAX_SECONDS } from './video'

export type GalleryPickResult =
  | { kind: 'photo'; result: CapturedPhotoResult }
  | { kind: 'video'; result: RecordedVideoResult }

export function probeVideoDurationSec(file: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return Promise.resolve(0)
  }
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    const url = URL.createObjectURL(file)
    const cleanup = () => {
      try {
        URL.revokeObjectURL(url)
      } catch {
        // Ignore URL cleanup
      }
      video.removeAttribute('src')
    }
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0
      cleanup()
      resolve(dur)
    }
    video.onerror = () => {
      cleanup()
      reject(new Error('Unable to read video duration. Please pick another file.'))
    }
    video.src = url
  })
}

export async function processPickedMediaFile(
  file: File | Blob,
  options: {
    allows?: MediaAllows
    maxVideoSeconds?: number
    probeDurationFn?: (blob: Blob) => Promise<number>
  } = {}
): Promise<GalleryPickResult> {
  const allows = options.allows ?? 'both'
  const maxVideoSec = options.maxVideoSeconds ?? CAMERA_SCREEN_VIDEO_MAX_SECONDS
  const mime = (file.type || '').toLowerCase()
  const fileName = 'name' in file ? String(file.name).toLowerCase() : ''
  const isVideo =
    mime.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(fileName)

  if (isVideo) {
    if (allows === 'photo') {
      throw new Error('Only photos are allowed for this field.')
    }
    const probe = options.probeDurationFn ?? probeVideoDurationSec
    const durationSec = await probe(file)
    if (durationSec > maxVideoSec) {
      throw new Error(
        `Video is ${Math.ceil(durationSec)}s long. Videos must be ${maxVideoSec} seconds or shorter.`
      )
    }
    return {
      kind: 'video',
      result: {
        blob: file,
        mimeType: mime || 'video/mp4',
        durationMs: Math.round(durationSec * 1000),
        sizeBytes: file.size,
        elapsedMs: 0,
      },
    }
  }

  if (allows === 'video') {
    throw new Error('Only videos are allowed for this field.')
  }

  const photo = await processPickedPhotoFile(file, 'gallery')
  return { kind: 'photo', result: photo }
}

export function pickGalleryMedia(options?: {
  allows?: MediaAllows
  maxVideoSeconds?: number
}): Promise<GalleryPickResult> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('File picker is unavailable outside the browser.'))
  }
  const allows = options?.allows ?? 'both'
  const accept =
    allows === 'photo'
      ? 'image/*'
      : allows === 'video'
        ? 'video/*'
        : 'image/*,video/*'

  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.style.display = 'none'

    let settled = false
    const cleanup = () => input.remove()

    input.onchange = async () => {
      if (settled) return
      settled = true
      const file = input.files?.[0]
      cleanup()
      if (!file) {
        reject(new Error('No media selected.'))
        return
      }
      try {
        const res = await processPickedMediaFile(file, {
          allows,
          maxVideoSeconds: options?.maxVideoSeconds,
        })
        resolve(res)
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to load selected media.', { cause: err }))
      }
    }

    input.oncancel = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('Media selection cancelled.'))
    }

    document.body.appendChild(input)
    input.click()
  })
}
