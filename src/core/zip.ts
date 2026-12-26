/**
 * Pure TypeScript, zero-dependency ZIP archive encoder and decoder.
 * Implements the standard PKZIP format with uncompressed storage (Store method).
 * Universal, lossless, offline-first, and fully compatible with OS unzippers.
 */

// CRC-32 table generator
const crcTable = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  crcTable[i] = c
}

export function computeCRC32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export interface ZipFileInput {
  name: string
  content: Uint8Array | string
}

const INCOMPRESSIBLE_MEDIA_EXT = /\.(?:jpg|jpeg|png|webp|gif|mp4|webm|m4a|mp3|ogg|opus|zip)$/i

async function deflateRawBytes(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null
  try {
    const cs = new CompressionStream('deflate-raw')
    const writer = cs.writable.getWriter()
    const writePromise = (async () => {
      await writer.write(new Uint8Array(data))
      await writer.close()
    })()

    const reader = cs.readable.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        chunks.push(value)
      }
    }
    await writePromise
    const out = new Uint8Array(total)
    let offset = 0
    for (const c of chunks) {
      out.set(c, offset)
      offset += c.byteLength
    }
    return out
  } catch {
    return null
  }
}

function assembleZipFromEntries(
  prepared: Array<{
    nameBytes: Uint8Array
    payload: Uint8Array
    crc: number
    uncompressedSize: number
    method: number
  }>
): Uint8Array {
  if (prepared.length > 65535) {
    throw new Error('ZIP archive exceeds 65535 entries (Zip64 not supported)')
  }
  const localHeaderChunks: Uint8Array[] = []
  const centralDirChunks: Uint8Array[] = []

  let offset = 0
  const dosTime = (12 << 11) | (0 << 5) | (0 >> 1)
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1

  for (const item of prepared) {
    const compressedSize = item.payload.length
    const localHeader = new Uint8Array(30 + item.nameBytes.length + compressedSize)
    const lView = new DataView(localHeader.buffer)

    lView.setUint32(0, 0x04034b50, true)
    lView.setUint16(4, 20, true)
    lView.setUint16(6, 0x0800, true)
    lView.setUint16(8, item.method, true)
    lView.setUint16(10, dosTime, true)
    lView.setUint16(12, dosDate, true)
    lView.setUint32(14, item.crc, true)
    lView.setUint32(18, compressedSize, true)
    lView.setUint32(22, item.uncompressedSize, true)
    lView.setUint16(26, item.nameBytes.length, true)
    lView.setUint16(28, 0, true)

    localHeader.set(item.nameBytes, 30)
    localHeader.set(item.payload, 30 + item.nameBytes.length)
    localHeaderChunks.push(localHeader)

    const cdHeader = new Uint8Array(46 + item.nameBytes.length)
    const cdView = new DataView(cdHeader.buffer)

    cdView.setUint32(0, 0x02014b50, true)
    cdView.setUint16(4, 20, true)
    cdView.setUint16(6, 20, true)
    cdView.setUint16(8, 0x0800, true)
    cdView.setUint16(10, item.method, true)
    cdView.setUint16(12, dosTime, true)
    cdView.setUint16(14, dosDate, true)
    cdView.setUint32(16, item.crc, true)
    cdView.setUint32(20, compressedSize, true)
    cdView.setUint32(24, item.uncompressedSize, true)
    cdView.setUint16(28, item.nameBytes.length, true)
    cdView.setUint16(30, 0, true)
    cdView.setUint16(32, 0, true)
    cdView.setUint16(34, 0, true)
    cdView.setUint16(36, 0, true)
    cdView.setUint32(38, 0, true)
    cdView.setUint32(42, offset, true)

    cdHeader.set(item.nameBytes, 46)
    centralDirChunks.push(cdHeader)
    offset += localHeader.length
  }

  let cdSize = 0
  for (const c of centralDirChunks) cdSize += c.length

  const eocd = new Uint8Array(22)
  const eView = new DataView(eocd.buffer)
  eView.setUint32(0, 0x06054b50, true)
  eView.setUint16(4, 0, true)
  eView.setUint16(6, 0, true)
  eView.setUint16(8, prepared.length, true)
  eView.setUint16(10, prepared.length, true)
  eView.setUint32(12, cdSize, true)
  eView.setUint32(16, offset, true)
  eView.setUint16(20, 0, true)

  const totalSize = offset + cdSize + 22
  const result = new Uint8Array(totalSize)
  let ptr = 0
  for (const chunk of localHeaderChunks) {
    result.set(chunk, ptr)
    ptr += chunk.length
  }
  for (const chunk of centralDirChunks) {
    result.set(chunk, ptr)
    ptr += chunk.length
  }
  result.set(eocd, ptr)
  return result
}

/**
 * Creates a standard uncompressed PKZIP file from an array of files.
 */
export function createZipArchive(files: ZipFileInput[]): Uint8Array {
  const encoder = new TextEncoder()
  return assembleZipFromEntries(
    files.map((file) => {
      const contentBytes =
        typeof file.content === 'string' ? encoder.encode(file.content) : file.content
      return {
        nameBytes: encoder.encode(file.name),
        payload: contentBytes,
        crc: computeCRC32(contentBytes),
        uncompressedSize: contentBytes.length,
        method: 0,
      }
    })
  )
}

/**
 * Creates a PKZIP archive using raw Deflate (method 8) for compressible files
 * and Store (method 0) for already-compressed media or tiny entries.
 */
export async function createCompressedZipArchiveAsync(files: ZipFileInput[]): Promise<Uint8Array> {
  const encoder = new TextEncoder()
  const prepared = await Promise.all(
    files.map(async (file) => {
      const contentBytes =
        typeof file.content === 'string' ? encoder.encode(file.content) : file.content
      const crc = computeCRC32(contentBytes)
      let payload = contentBytes
      let method = 0
      if (contentBytes.length >= 256 && !INCOMPRESSIBLE_MEDIA_EXT.test(file.name)) {
        const deflated = await deflateRawBytes(contentBytes)
        if (deflated && deflated.length < contentBytes.length) {
          payload = deflated
          method = 8
        }
      }
      return {
        nameBytes: encoder.encode(file.name),
        payload,
        crc,
        uncompressedSize: contentBytes.length,
        method,
      }
    })
  )
  return assembleZipFromEntries(prepared)
}

export interface ExtractedZipFile {
  name: string
  content: Uint8Array
  text: () => string
}

/**
 * Parses and extracts files from a PKZIP archive.
 */
export function readZipArchive(data: Uint8Array): ExtractedZipFile[] {
  const decoder = new TextDecoder()
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const files: ExtractedZipFile[] = []

  // 1. Locate End of Central Directory (search from end)
  let eocdOffset = -1
  for (let i = data.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true)
      if (i + 22 + commentLen !== data.length) continue
      const cdSizeCheck = view.getUint32(i + 12, true)
      const cdOffsetCheck = view.getUint32(i + 16, true)
      if (cdOffsetCheck + cdSizeCheck <= i) {
        eocdOffset = i
        break
      }
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP file: End of Central Directory record not found')
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive exceeds maximum allowed entry count (${MAX_ZIP_ENTRIES})`)
  }

  let cursor = cdOffset
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > data.length) break
    const cdSig = view.getUint32(cursor, true)
    if (cdSig !== 0x02014b50) break

    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)

    if (cursor + 46 + nameLen > data.length) {
      throw new Error('Corrupted ZIP entry header')
    }

    const nameBytes = data.subarray(cursor + 46, cursor + 46 + nameLen)
    const filename = decoder.decode(nameBytes)

    // Path traversal & null-byte guard
    if (
      filename.includes('\0') ||
      filename.startsWith('/') ||
      filename.startsWith('\\') ||
      filename.split(/[/\\]/).includes('..')
    ) {
      throw new Error(`Unsafe ZIP entry path rejected: ${filename}`)
    }

    // Read file data from local header
    if (localOffset + 30 <= data.length) {
      const lSig = view.getUint32(localOffset, true)
      if (lSig === 0x04034b50) {
        const compMethod = view.getUint16(localOffset + 8, true)
        if (compMethod !== 0) {
          throw new Error(`Unsupported synchronous compression method (${compMethod}) for ${filename}; use readZipArchiveAsync`)
        }
        const lNameLen = view.getUint16(localOffset + 26, true)
        const lExtraLen = view.getUint16(localOffset + 28, true)
        const compSize = view.getUint32(localOffset + 18, true)
        const dataStart = localOffset + 30 + lNameLen + lExtraLen
        if (dataStart + compSize > data.length) {
          throw new Error(`Truncated ZIP entry data for ${filename}`)
        }
        const fileBytes = data.subarray(dataStart, dataStart + compSize)

        files.push({
          name: filename,
          content: fileBytes,
          text: () => decoder.decode(fileBytes),
        })
      }
    }

    cursor += 46 + nameLen + extraLen + commentLen
  }

  return files
}

export const MAX_ZIP_ENTRIES = 50000
export const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
export const MAX_ZIP_MEDIA_ENTRY_BYTES = 250 * 1024 * 1024
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 2 * 1024 * 1024 * 1024
export const MAX_ZIP_COMPRESSION_RATIO = 50

export interface ReadZipOptions {
  maxEntries?: number
  maxEntryBytes?: number
  maxMediaEntryBytes?: number
  maxTotalBytes?: number
}

async function inflateRawBytes(
  compressed: Uint8Array,
  maxBytes = MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw')
    const writer = ds.writable.getWriter()
    const writePromise = (async () => {
      await writer.write(new Uint8Array(compressed))
      await writer.close()
    })()

    const reader = ds.readable.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          total += value.byteLength
          if (total > maxBytes) {
            await reader.cancel().catch(() => {})
            throw new Error(`ZIP entry inflated beyond ${Math.round(maxBytes / (1024 * 1024))} MB limit`)
          }
          chunks.push(value)
        }
      }
      await writePromise
    } catch (err) {
      await writer.abort(err).catch(() => {})
      throw err
    }

    const out = new Uint8Array(total)
    let offset = 0
    for (const c of chunks) {
      out.set(c, offset)
      offset += c.byteLength
    }
    return out
  }
    throw new Error('Deflate decompression requires Web Compression Streams support in this runtime.')
}

/**
 * Streams through ZIP archive entries one-by-one without holding all inflated media
 * blobs simultaneously in memory. Enforces path safety, entry count, per-entry limits,
 * and zip-bomb compression ratio guards.
 */
export async function iterateZipArchiveAsync(
  data: Uint8Array,
  onEntry: (file: ExtractedZipFile) => Promise<void> | void,
  options: ReadZipOptions = {}
): Promise<void> {
  const decoder = new TextDecoder()
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)

  const maxEntries = options.maxEntries ?? MAX_ZIP_ENTRIES
  const maxEntryBytes = options.maxEntryBytes ?? MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES
  const maxMediaBytes = options.maxMediaEntryBytes ?? MAX_ZIP_MEDIA_ENTRY_BYTES
  const maxTotalBytes = options.maxTotalBytes ?? MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES

  let eocdOffset = -1
  for (let i = data.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true)
      if (i + 22 + commentLen !== data.length) continue
      const cdSizeCheck = view.getUint32(i + 12, true)
      const cdOffsetCheck = view.getUint32(i + 16, true)
      if (cdOffsetCheck + cdSizeCheck <= i) {
        eocdOffset = i
        break
      }
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP file: End of Central Directory record not found')
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)
  if (totalEntries > maxEntries) {
    throw new Error(`ZIP archive exceeds maximum allowed entry count (${maxEntries})`)
  }

  let totalUncompressedBytes = 0
  let cursor = cdOffset
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > data.length) break
    const cdSig = view.getUint32(cursor, true)
    if (cdSig !== 0x02014b50) break

    const nameLen = view.getUint16(cursor + 28, true)
    const extraLen = view.getUint16(cursor + 30, true)
    const commentLen = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const cdCompSize = view.getUint32(cursor + 20, true)
    const cdUncompSize = view.getUint32(cursor + 24, true)

    if (cursor + 46 + nameLen > data.length) {
      throw new Error('Corrupted ZIP entry header')
    }

    const filename = decoder.decode(data.subarray(cursor + 46, cursor + 46 + nameLen))
    if (
      filename.includes('\0') ||
      filename.startsWith('/') ||
      filename.startsWith('\\') ||
      filename.split(/[/\\]/).includes('..')
    ) {
      throw new Error(`Unsafe ZIP entry path rejected: ${filename}`)
    }

    const isMediaEntry =
      filename.startsWith('media/') ||
      filename.startsWith('chapterPhotos/') ||
      filename.startsWith('stickers/')
    const entryCap = isMediaEntry ? maxMediaBytes : maxEntryBytes

    if (cdUncompSize > entryCap) {
      throw new Error(
        `ZIP entry ${filename} exceeds ${Math.round(entryCap / (1024 * 1024))} MB limit`
      )
    }

    if (localOffset + 30 <= data.length && view.getUint32(localOffset, true) === 0x04034b50) {
      const compMethod = view.getUint16(localOffset + 8, true)
      const lNameLen = view.getUint16(localOffset + 26, true)
      const lExtraLen = view.getUint16(localOffset + 28, true)
      const localCompSize = view.getUint32(localOffset + 18, true)
      const compSize = localCompSize > 0 ? localCompSize : cdCompSize
      const dataStart = localOffset + 30 + lNameLen + lExtraLen

      if (dataStart + compSize > data.length) {
        throw new Error(`Truncated ZIP entry data for ${filename}`)
      }

      const rawBytes = data.subarray(dataStart, dataStart + compSize)
      let fileBytes: Uint8Array
      if (compMethod === 0) {
        fileBytes = rawBytes
      } else if (compMethod === 8) {
        fileBytes = await inflateRawBytes(rawBytes, entryCap)
      } else {
        throw new Error(`Unsupported ZIP compression method (${compMethod}) for ${filename}`)
      }

      if (fileBytes.length > entryCap) {
        throw new Error(
          `ZIP entry ${filename} inflated beyond ${Math.round(entryCap / (1024 * 1024))} MB limit`
        )
      }

      if (
        !isMediaEntry &&
        compMethod === 8 &&
        fileBytes.length > Math.max(4096, rawBytes.length * MAX_ZIP_COMPRESSION_RATIO)
      ) {
        throw new Error(`Suspicious compression ratio (zip bomb guard) for ${filename}`)
      }

      totalUncompressedBytes += fileBytes.length
      if (totalUncompressedBytes > maxTotalBytes) {
        throw new Error('ZIP archive exceeds maximum total uncompressed limit')
      }

      await onEntry({
        name: filename,
        content: fileBytes,
        text: () => decoder.decode(fileBytes),
      })
    }

    cursor += 46 + nameLen + extraLen + commentLen
  }
}

/**
 * Async ZIP reader supporting both Store (method 0) and Deflate (method 8),
 * with zip-bomb limits on entry count, per-entry size, total inflated bytes, and ratio.
 */
export async function readZipArchiveAsync(
  data: Uint8Array,
  options: ReadZipOptions = {}
): Promise<ExtractedZipFile[]> {
  const files: ExtractedZipFile[] = []
  await iterateZipArchiveAsync(
    data,
    (file) => {
      files.push(file)
    },
    options
  )
  return files
}
