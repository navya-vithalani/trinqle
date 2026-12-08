import { Directory, Filesystem } from '@capacitor/filesystem'
import { isNativePlatform } from '../native/platform'
import type { StorageDiagnosticResult } from './types'

export interface StorageTestFilesystemAdapter {
  writeText: (path: string, data: string) => Promise<void>
  readText: (path: string) => Promise<string>
  deleteFile: (path: string) => Promise<void>
}

function createCapacitorDataFsAdapter(): StorageTestFilesystemAdapter {
  return {
    async writeText(path: string, data: string) {
      await Filesystem.writeFile({
        path,
        data,
        directory: Directory.Data,
        recursive: true,
      })
    },
    async readText(path: string) {
      const res = await Filesystem.readFile({
        path,
        directory: Directory.Data,
      })
      return typeof res.data === 'string' ? res.data : await res.data.text()
    },
    async deleteFile(path: string) {
      await Filesystem.deleteFile({
        path,
        directory: Directory.Data,
      })
    },
  }
}

export async function runStorageDiagnosticTest(options?: {
  fsAdapter?: StorageTestFilesystemAdapter
  forceNative?: boolean
}): Promise<StorageDiagnosticResult> {
  const startedAt = Date.now()
  const isNative = options?.forceNative ?? isNativePlatform()

  let usageBytes: number | null = null
  let quotaBytes: number | null = null
  let persisted: boolean | null = null

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate()
        usageBytes = typeof est.usage === 'number' ? est.usage : null
        quotaBytes = typeof est.quota === 'number' ? est.quota : null
      }
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted()
      }
    } catch {
      // Ignore storage estimate errors
    }
  }

  let nativeWriteReadDeleteOk: boolean | null = null
  let nativeDetail = 'Browser mode (Capacitor Filesystem runs on Android).'

  if (isNative) {
    const adapter = options?.fsAdapter ?? createCapacitorDataFsAdapter()
    const testPath = `trinqle_diag_${Date.now()}.txt`
    const payload = btoa('trinqle-storage-check')
    try {
      await adapter.writeText(testPath, payload)
      const readBack = await adapter.readText(testPath)
      await adapter.deleteFile(testPath)
      nativeWriteReadDeleteOk = readBack.trim() === payload
      nativeDetail = nativeWriteReadDeleteOk
        ? 'Directory.Data write, read, and delete succeeded.'
        : 'Read-back payload mismatch in Directory.Data.'
    } catch (err: unknown) {
      nativeWriteReadDeleteOk = false
      nativeDetail =
        err instanceof Error && err.message
          ? err.message
          : 'Capacitor Directory.Data test failed.'
    }
  }

  return {
    nativeFilesystemTested: isNative,
    nativeWriteReadDeleteOk,
    nativeDetail,
    usageBytes,
    quotaBytes,
    persisted,
    elapsedMs: Math.max(0, Date.now() - startedAt),
  }
}
