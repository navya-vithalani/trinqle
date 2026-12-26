/**
 * ZIP archive encoder/decoder backed by `fflate` (Store for media, Deflate for JSON/text).
 * Enforces path-traversal, entry-count, per-entry, and total uncompressed byte limits.
 */
import { Unzip, UnzipInflate, zipSync, unzipSync, type Zippable } from 'fflate'

export interface ZipFileInput {
  name: string
  content: Uint8Array | string
}

export interface ExtractedZipFile {
  name: string
  content: Uint8Array
  text: () => string
}

export interface ReadZipOptions {
  maxEntries?: number
  maxEntryBytes?: number
  maxMediaEntryBytes?: number
  maxTotalBytes?: number
}

export const MAX_ZIP_ENTRIES = 50000
export const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
export const MAX_ZIP_MEDIA_ENTRY_BYTES = 250 * 1024 * 1024
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024
export const MAX_ZIP_COMPRESSION_RATIO = 200

const INCOMPRESSIBLE_MEDIA_EXT = /\.(?:jpg|jpeg|png|webp|gif|mp4|webm|m4a|mp3|ogg|opus|zip)$/i
const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

function assertSafeZipPath(filename: string): void {
  if (
    filename.includes('\0') ||
    filename.startsWith('/') ||
    filename.startsWith('\\') ||
    filename.split(/[/\\]/).includes('..')
  ) {
    throw new Error(`Unsafe ZIP entry path rejected: ${filename}`)
  }
}

function isMediaPath(filename: string): boolean {
  return (
    filename.startsWith('media/') ||
    filename.startsWith('chapterPhotos/') ||
    filename.startsWith('stickers/')
  )
}

function toZippable(files: ZipFileInput[], compress: boolean): Zippable {
  if (files.length > 65535) {
    throw new Error('ZIP archive exceeds 65535 entries (Zip64 not supported)')
  }
  const out: Zippable = {}
  for (const file of files) {
    assertSafeZipPath(file.name)
    const bytes = typeof file.content === 'string' ? textEncoder.encode(file.content) : file.content
    const level: 0 | 6 =
      compress && bytes.length >= 256 && !INCOMPRESSIBLE_MEDIA_EXT.test(file.name) ? 6 : 0
    out[file.name] = [bytes, { level }]
  }
  return out
}

export function createZipArchive(files: ZipFileInput[]): Uint8Array {
  return zipSync(toZippable(files, false))
}

export async function createCompressedZipArchiveAsync(files: ZipFileInput[]): Promise<Uint8Array> {
  return zipSync(toZippable(files, true))
}

export function readZipArchive(data: Uint8Array): ExtractedZipFile[] {
  const entries = unzipSync(data, {
    filter(file) {
      assertSafeZipPath(file.name)
      return true
    },
  })
  const names = Object.keys(entries)
  if (names.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive exceeds maximum allowed entry count (${MAX_ZIP_ENTRIES})`)
  }
  return names.map((name) => {
    const content = entries[name]
    return { name, content, text: () => textDecoder.decode(content) }
  })
}

export async function iterateZipArchiveAsync(
  data: Uint8Array,
  onEntry: (file: ExtractedZipFile) => Promise<void> | void,
  options: ReadZipOptions = {}
): Promise<void> {
  const maxEntries = options.maxEntries ?? MAX_ZIP_ENTRIES
  const maxEntryBytes = options.maxEntryBytes ?? MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES
  const maxMediaBytes = options.maxMediaEntryBytes ?? MAX_ZIP_MEDIA_ENTRY_BYTES
  const maxTotalBytes = options.maxTotalBytes ?? MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES

  let entryCount = 0
  let totalUncompressedBytes = 0
  let fatalError: unknown = null
  const pending: ExtractedZipFile[] = []

  const unzipper = new Unzip((file) => {
    if (fatalError) return
    try {
      entryCount++
      if (entryCount > maxEntries) {
        throw new Error(`ZIP archive exceeds maximum allowed entry count (${maxEntries})`)
      }
      assertSafeZipPath(file.name)
      const cap = isMediaPath(file.name) ? maxMediaBytes : maxEntryBytes
      if (typeof file.originalSize === 'number' && file.originalSize > cap) {
        throw new Error(`ZIP entry ${file.name} exceeds ${Math.round(cap / (1024 * 1024))} MB limit`)
      }

      const chunks: Uint8Array[] = []
      let size = 0
      file.ondata = (err, chunk, final) => {
        if (fatalError) return
        if (err) {
          fatalError = err
          return
        }
        size += chunk.byteLength
        if (size > cap) {
          fatalError = new Error(`ZIP entry ${file.name} inflated beyond ${Math.round(cap / (1024 * 1024))} MB limit`)
          return
        }
        if (
          !isMediaPath(file.name) &&
          typeof file.size === 'number' &&
          file.size > 0 &&
          size > Math.max(16384, file.size * MAX_ZIP_COMPRESSION_RATIO)
        ) {
          fatalError = new Error(`Suspicious compression ratio (zip bomb guard) for ${file.name}`)
          return
        }
        chunks.push(chunk)
        if (final) {
          totalUncompressedBytes += size
          if (totalUncompressedBytes > maxTotalBytes) {
            fatalError = new Error('ZIP archive exceeds maximum total uncompressed limit')
            return
          }
          const out = new Uint8Array(size)
          let offset = 0
          for (const c of chunks) {
            out.set(c, offset)
            offset += c.byteLength
          }
          pending.push({ name: file.name, content: out, text: () => textDecoder.decode(out) })
        }
      }
      file.start()
    } catch (err) {
      fatalError = err
    }
  })
  unzipper.register(UnzipInflate)
  unzipper.push(data, true)

  if (fatalError) throw fatalError
  for (const item of pending) {
    await onEntry(item)
  }
}

export async function readZipArchiveAsync(
  data: Uint8Array,
  options: ReadZipOptions = {}
): Promise<ExtractedZipFile[]> {
  const files: ExtractedZipFile[] = []
  await iterateZipArchiveAsync(data, (file) => { files.push(file) }, options)
  return files
}
