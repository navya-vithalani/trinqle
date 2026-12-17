import { Filesystem, Directory } from '@capacitor/filesystem'
import { isNativePlatform } from '../native/platform'

export interface MediaFileAdapter {
  writeFile(path: string, blob: Blob): Promise<void>
  readFile(path: string): Promise<Blob | null>
  deleteFile(path: string): Promise<void>
  exists(path: string): Promise<boolean>
  listPaths(): Promise<string[]>
  clearAll?(): Promise<void>
}

export function normalizeMediaPath(relPath: string): string {
  const clean = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!clean || clean.includes('..')) {
    throw new Error(`Invalid media file path: ${relPath}`)
  }
  return clean
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader()
      reader.onload = () => {
        const result = String(reader.result || '')
        const commaIdx = result.indexOf(',')
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
      }
      reader.onerror = () => reject(reader.error ?? new Error('Failed to encode blob as base64'))
      reader.readAsDataURL(blob)
      return
    }
    blob
      .arrayBuffer()
      .then((buf) => {
        const bytes = new Uint8Array(buf)
        let bin = ''
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
        resolve(btoa(bin))
      })
      .catch(reject)
  })
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64
  const binary = atob(clean)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

/**
 * In-memory media file store for unit tests and SSR environments.
 */
export class InMemoryMediaFileAdapter implements MediaFileAdapter {
  private files = new Map<string, Blob>()

  async writeFile(path: string, blob: Blob): Promise<void> {
    this.files.set(normalizeMediaPath(path), blob)
  }

  async readFile(path: string): Promise<Blob | null> {
    return this.files.get(normalizeMediaPath(path)) ?? null
  }

  async deleteFile(path: string): Promise<void> {
    this.files.delete(normalizeMediaPath(path))
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(normalizeMediaPath(path))
  }

  async listPaths(): Promise<string[]> {
    return Array.from(this.files.keys()).sort()
  }

  async clearAll(): Promise<void> {
    this.files.clear()
  }
}

const MEDIA_BLOB_DB_NAME = 'trinqle_media_blobs'
const MEDIA_BLOB_STORE = 'files'

function openBlobDatabase(dbName = MEDIA_BLOB_DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable for media blob storage'))
      return
    }
    const req = indexedDB.open(dbName, 1)
    req.onupgradeneeded = () => {
      const idb = req.result
      if (!idb.objectStoreNames.contains(MEDIA_BLOB_STORE)) {
        idb.createObjectStore(MEDIA_BLOB_STORE, { keyPath: 'path' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Failed to open media blob DB'))
  })
}

/**
 * Browser / PWA file adapter storing media binary blobs outside the main database
 * in a dedicated IndexedDB store (`trinqle_media_blobs`).
 */
export class WebIndexedDbMediaFileAdapter implements MediaFileAdapter {
  constructor(private dbName = MEDIA_BLOB_DB_NAME) {}

  async writeFile(path: string, blob: Blob): Promise<void> {
    const key = normalizeMediaPath(path)
    const idb = await openBlobDatabase(this.dbName)
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction(MEDIA_BLOB_STORE, 'readwrite')
        tx.objectStore(MEDIA_BLOB_STORE).put({ path: key, blob, updatedAt: Date.now() })
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Failed writing media blob'))
      })
    } finally {
      idb.close()
    }
  }

  async readFile(path: string): Promise<Blob | null> {
    const key = normalizeMediaPath(path)
    const idb = await openBlobDatabase(this.dbName)
    try {
      return await new Promise<Blob | null>((resolve, reject) => {
        const tx = idb.transaction(MEDIA_BLOB_STORE, 'readonly')
        const req = tx.objectStore(MEDIA_BLOB_STORE).get(key)
        req.onsuccess = () => {
          const rec = req.result as { blob?: Blob } | undefined
          resolve(rec?.blob ?? null)
        }
        req.onerror = () => reject(req.error ?? new Error('Failed reading media blob'))
      })
    } finally {
      idb.close()
    }
  }

  async deleteFile(path: string): Promise<void> {
    const key = normalizeMediaPath(path)
    const idb = await openBlobDatabase(this.dbName)
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction(MEDIA_BLOB_STORE, 'readwrite')
        tx.objectStore(MEDIA_BLOB_STORE).delete(key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Failed deleting media blob'))
      })
    } finally {
      idb.close()
    }
  }

  async exists(path: string): Promise<boolean> {
    const blob = await this.readFile(path)
    return blob !== null
  }

  async listPaths(): Promise<string[]> {
    const idb = await openBlobDatabase(this.dbName)
    try {
      return await new Promise<string[]>((resolve, reject) => {
        const tx = idb.transaction(MEDIA_BLOB_STORE, 'readonly')
        const req = tx.objectStore(MEDIA_BLOB_STORE).getAllKeys()
        req.onsuccess = () => {
          const keys = (req.result ?? []).map(String).sort()
          resolve(keys)
        }
        req.onerror = () => reject(req.error ?? new Error('Failed listing media blobs'))
      })
    } finally {
      idb.close()
    }
  }

  async clearAll(): Promise<void> {
    const idb = await openBlobDatabase(this.dbName)
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction(MEDIA_BLOB_STORE, 'readwrite')
        tx.objectStore(MEDIA_BLOB_STORE).clear()
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Failed clearing media blobs'))
      })
    } finally {
      idb.close()
    }
  }
}

function guessMimeFromMediaPath(path: string): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.mp4')) return 'video/mp4'
  if (lower.endsWith('.webm')) return 'video/webm'
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/webm'
  if (lower.endsWith('.m4a')) return 'audio/mp4'
  return 'application/octet-stream'
}

/**
 * Android APK app-private Capacitor Filesystem media adapter (`Directory.Data`).
 */
export class NativeFilesystemMediaFileAdapter implements MediaFileAdapter {
  async writeFile(path: string, blob: Blob): Promise<void> {
    const clean = normalizeMediaPath(path)
    const b64 = await blobToBase64(blob)
    await Filesystem.writeFile({
      directory: Directory.Data,
      path: clean,
      data: b64,
      recursive: true,
    })
  }

  async readFile(path: string): Promise<Blob | null> {
    const clean = normalizeMediaPath(path)
    try {
      const res = await Filesystem.readFile({
        directory: Directory.Data,
        path: clean,
      })
      if (res.data instanceof Blob) {
        return res.data
      }
      const bytes = base64ToUint8Array(String(res.data || ''))
      const copy = new Uint8Array(bytes.byteLength)
      copy.set(bytes)
      return new Blob([copy.buffer], { type: guessMimeFromMediaPath(clean) })
    } catch {
      return null
    }
  }

  async deleteFile(path: string): Promise<void> {
    const clean = normalizeMediaPath(path)
    try {
      await Filesystem.deleteFile({
        directory: Directory.Data,
        path: clean,
      })
    } catch {
      // Ignore already-missing file
    }
  }

  async exists(path: string): Promise<boolean> {
    const clean = normalizeMediaPath(path)
    try {
      await Filesystem.stat({
        directory: Directory.Data,
        path: clean,
      })
      return true
    } catch {
      return false
    }
  }

  async listPaths(): Promise<string[]> {
    const paths: string[] = []
    const scanDir = async (dir: string) => {
      try {
        const res = await Filesystem.readdir({ directory: Directory.Data, path: dir })
        for (const entry of res.files) {
          const full = dir ? `${dir}/${entry.name}` : entry.name
          if (entry.type === 'directory') {
            await scanDir(full)
          } else {
            paths.push(full)
          }
        }
      } catch {
        // Directory may not exist yet
      }
    }
    await scanDir('media')
    return paths.sort()
  }

  async clearAll(): Promise<void> {
    try {
      await Filesystem.rmdir({
        directory: Directory.Data,
        path: 'media',
        recursive: true,
      })
    } catch {
      // Directory may not exist yet
    }
  }
}

let cachedAdapter: MediaFileAdapter | null = null

export function getDefaultMediaFileAdapter(): MediaFileAdapter {
  if (cachedAdapter) return cachedAdapter
  if (isNativePlatform()) {
    cachedAdapter = new NativeFilesystemMediaFileAdapter()
  } else if (typeof indexedDB !== 'undefined') {
    cachedAdapter = new WebIndexedDbMediaFileAdapter()
  } else {
    cachedAdapter = new InMemoryMediaFileAdapter()
  }
  return cachedAdapter
}
