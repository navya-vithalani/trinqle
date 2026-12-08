import { compressPhoto } from '../photoCompression'
import type { CapturedPhotoResult } from './types'

export const CAPTURE_PHOTO_MAX_SIDE = 1600
export const CAPTURE_PHOTO_QUALITY = 0.85

export function stopMediaStream(stream: MediaStream | null | undefined): void {
  if (!stream) return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // Ignore track stop errors
    }
  }
}

export async function openCameraStream(
  options: { facingMode?: 'environment' | 'user'; audio?: boolean } = {}
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera access is not supported in this environment.')
  }
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: options.facingMode ?? 'environment' },
    audio: Boolean(options.audio),
  })
}

export async function captureFrameFromVideo(
  videoEl: HTMLVideoElement,
  startedAtMs = Date.now(),
  maxDimension = CAPTURE_PHOTO_MAX_SIDE,
  quality = CAPTURE_PHOTO_QUALITY
): Promise<CapturedPhotoResult> {
  const width = videoEl.videoWidth || 1280
  const height = videoEl.videoHeight || 720
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for photo capture.')
  }
  ctx.drawImage(videoEl, 0, 0, width, height)

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) reject(new Error('Failed to encode camera frame.'))
        else resolve(b)
      },
      'image/jpeg',
      0.95
    )
  })

  const compressed = await compressPhoto(rawBlob, maxDimension, quality)
  return {
    blob: compressed.blob,
    width: compressed.width,
    height: compressed.height,
    rawBytes: rawBlob.size,
    compressedBytes: compressed.sizeBytes,
    elapsedMs: Math.max(0, Date.now() - startedAtMs),
    source: 'camera',
  }
}

/**
 * Captures a single photo using getUserMedia and compresses to 1600px longest side.
 * Releases the camera stream immediately after capturing.
 */
export async function capturePhoto(options?: {
  facingMode?: 'environment' | 'user'
  maxDimension?: number
  quality?: number
}): Promise<CapturedPhotoResult> {
  const startedAt = Date.now()
  const stream = await openCameraStream({ facingMode: options?.facingMode, audio: false })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  try {
    video.srcObject = stream
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup()
        resolve()
      }
      const onErr = () => {
        cleanup()
        reject(new Error('Camera preview failed to initialize.'))
      }
      const cleanup = () => {
        video.removeEventListener('loadeddata', onLoaded)
        video.removeEventListener('error', onErr)
      }
      video.addEventListener('loadeddata', onLoaded, { once: true })
      video.addEventListener('error', onErr, { once: true })
      void video.play().catch(() => {})
    })
    return await captureFrameFromVideo(
      video,
      startedAt,
      options?.maxDimension ?? CAPTURE_PHOTO_MAX_SIDE,
      options?.quality ?? CAPTURE_PHOTO_QUALITY
    )
  } finally {
    video.srcObject = null
    stopMediaStream(stream)
  }
}

/**
 * Compresses a selected/picked File or Blob to 1600px longest side without persisting it.
 */
export async function processPickedPhotoFile(
  file: File | Blob,
  source: 'camera' | 'gallery' = 'gallery',
  maxDimension = CAPTURE_PHOTO_MAX_SIDE,
  quality = CAPTURE_PHOTO_QUALITY,
  compressFn = compressPhoto
): Promise<CapturedPhotoResult> {
  const startedAt = Date.now()
  const compressed = await compressFn(file, maxDimension, quality)
  return {
    blob: compressed.blob,
    width: compressed.width,
    height: compressed.height,
    rawBytes: file.size,
    compressedBytes: compressed.sizeBytes,
    elapsedMs: Math.max(0, Date.now() - startedAt),
    source,
  }
}

/**
 * Opens the system photo/file picker (no broad storage permissions required)
 * and returns a compressed transient CapturedPhotoResult.
 */
export function pickPhoto(options?: {
  capture?: 'environment' | 'user'
  maxDimension?: number
  quality?: number
}): Promise<CapturedPhotoResult> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('File picker is unavailable outside the browser.'))
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (options?.capture) {
      input.setAttribute('capture', options.capture)
    }
    input.style.display = 'none'

    let settled = false
    const cleanup = () => {
      input.remove()
    }

    input.onchange = async () => {
      if (settled) return
      settled = true
      const file = input.files?.[0]
      cleanup()
      if (!file) {
        reject(new Error('No photo selected.'))
        return
      }
      try {
        const res = await processPickedPhotoFile(
          file,
          options?.capture ? 'camera' : 'gallery',
          options?.maxDimension ?? CAPTURE_PHOTO_MAX_SIDE,
          options?.quality ?? CAPTURE_PHOTO_QUALITY
        )
        resolve(res)
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to process selected photo.', { cause: err }))
      }
    }

    input.oncancel = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('Photo selection cancelled.'))
    }

    document.body.appendChild(input)
    input.click()
  })
}
