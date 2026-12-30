import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import { SettingsRepository } from '../../data/repositories'
import { buildBackupV5ZipBytes, restoreBackupV5Zip } from '../backupV5'
import { daysBetween } from '../cycle'
import { logicalDateFromBoundary } from '../logicalDay'
import { base64ToUint8Array, uint8ToBase64 } from '../binary'
import { loadAppSettings } from '../settings'
import { isNativePlatform } from './platform'

export const NATIVE_AUTO_BACKUP_DIR = 'Trinqle'
export const NATIVE_AUTO_BACKUP_RETENTION = 5
export const SETTING_AUTO_BACKUP_ENABLED = 'native_auto_backup_enabled'
export const SETTING_AUTO_BACKUP_LAST_AT = 'native_auto_backup_last_at'
export const SETTING_AUTO_BACKUP_LAST_DATE = 'native_auto_backup_last_date'
export const SETTING_AUTO_BACKUP_LAST_FILE = 'native_auto_backup_last_file'
export const SETTING_AUTO_BACKUP_ERROR = 'native_auto_backup_error'

export type NativeAutoBackupTrigger = 'day_saved' | 'app_open' | 'manual'

export interface NativeAutoBackupStatus {
  supported: boolean
  enabled: boolean
  lastAutoBackupAt: number | null
  lastAutoBackupDate: string | null
  lastAutoBackupFile: string | null
  lastError: string | null
  folderLabel: string
}

async function ensureLegacyDocumentsStoragePermission(): Promise<void> {
  try {
    const fnCheck = Filesystem.checkPermissions
    if (typeof fnCheck !== 'function') return
    const status = await fnCheck.call(Filesystem)
    if (status?.publicStorage === 'prompt' || status?.publicStorage === 'prompt-with-rationale') {
      await Filesystem.requestPermissions?.()
    }
  } catch {
    // Scoped Storage on Android 11+ or test environments may omit publicStorage prompt
  }
}

async function pruneOldAutoBackups(keepLatest = NATIVE_AUTO_BACKUP_RETENTION): Promise<void> {
  const existing = await listNativeAutoBackups()
  const stale = existing.slice(keepLatest)
  for (const item of stale) {
    if (!item.name.startsWith('trinqle-auto-')) continue
    await Filesystem.deleteFile({
      directory: Directory.Documents,
      path: `${NATIVE_AUTO_BACKUP_DIR}/${item.name}`,
    }).catch(() => {})
  }
}

export async function getNativeAutoBackupStatus(
  db: TrinqleDB = defaultDb
): Promise<NativeAutoBackupStatus> {
  const settingsRepo = new SettingsRepository(db)
  const [enabled, lastAt, lastDate, lastFile, lastError] = await Promise.all([
    settingsRepo.getSetting<boolean>(SETTING_AUTO_BACKUP_ENABLED, true),
    settingsRepo.getSetting<number | null>(SETTING_AUTO_BACKUP_LAST_AT, null),
    settingsRepo.getSetting<string | null>(SETTING_AUTO_BACKUP_LAST_DATE, null),
    settingsRepo.getSetting<string | null>(SETTING_AUTO_BACKUP_LAST_FILE, null),
    settingsRepo.getSetting<string | null>(SETTING_AUTO_BACKUP_ERROR, null),
  ])
  return {
    supported: isNativePlatform(),
    enabled: enabled !== false,
    lastAutoBackupAt: typeof lastAt === 'number' ? lastAt : null,
    lastAutoBackupDate: typeof lastDate === 'string' ? lastDate : null,
    lastAutoBackupFile: typeof lastFile === 'string' ? lastFile : null,
    lastError: typeof lastError === 'string' ? lastError : null,
    folderLabel: `Documents/${NATIVE_AUTO_BACKUP_DIR}/`,
  }
}

export async function setNativeAutoBackupEnabled(
  enabled: boolean,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const settingsRepo = new SettingsRepository(db)
  await settingsRepo.setSetting(SETTING_AUTO_BACKUP_ENABLED, enabled)
}

function extractAutoBackupDate(name: string): string {
  const m = name.match(/trinqle-auto-(\d{4}-\d{2}-\d{2})\.zip$/)
  return m ? m[1] : ''
}

export async function listNativeAutoBackups(): Promise<
  Array<{ name: string; mtime?: number; size?: number }>
> {
  if (!isNativePlatform()) return []
  try {
    await ensureLegacyDocumentsStoragePermission()
    const res = await Filesystem.readdir({
      directory: Directory.Documents,
      path: NATIVE_AUTO_BACKUP_DIR,
    })
    return res.files
      .filter((f) => f.name.startsWith('trinqle-auto-') && f.name.endsWith('.zip'))
      .map((f) => ({ name: f.name, mtime: f.mtime, size: f.size }))
      .sort((a, b) => {
        const dateCmp = extractAutoBackupDate(b.name).localeCompare(extractAutoBackupDate(a.name))
        if (dateCmp !== 0) return dateCmp
        return (b.mtime ?? 0) - (a.mtime ?? 0)
      })
  } catch {
    return []
  }
}

export async function restoreNativeAutoBackupFile(
  filename: string,
  db: TrinqleDB = defaultDb
): Promise<void> {
  if (!isNativePlatform()) {
    throw new Error('Native automatic backup restore is available in the Android app.')
  }
  const cleanName = filename.replace(/[/\\]/g, '')
  const res = await Filesystem.readFile({
    directory: Directory.Documents,
    path: `${NATIVE_AUTO_BACKUP_DIR}/${cleanName}`,
  })
  const bytes =
    res.data instanceof Blob
      ? new Uint8Array(await res.data.arrayBuffer())
      : base64ToUint8Array(String(res.data || ''))
  await restoreBackupV5Zip(bytes, { db })
}

/**
 * Runs Backup v5 Data Backup (no media; small & fast) to Android `Documents/Trinqle/`.
 */
export async function runNativeAutoBackup(
  options: {
    trigger?: NativeAutoBackupTrigger
    db?: TrinqleDB
    logicalDateStr?: string
    force?: boolean
  } = {}
): Promise<{ backedUp: boolean; skippedReason?: string; filename?: string; error?: string }> {
  const db = options.db ?? defaultDb
  if (!isNativePlatform()) {
    return { backedUp: false, skippedReason: 'Not running in native Android app' }
  }

  const settingsRepo = new SettingsRepository(db)
  const appSettings = await loadAppSettings(db)
  if (!options.force && appSettings.backupSchedule === 'off') {
    return { backedUp: false, skippedReason: 'Backup schedule is off' }
  }

  const enabled = await settingsRepo.getSetting<boolean>(SETTING_AUTO_BACKUP_ENABLED, true)
  if (!options.force && enabled === false) {
    return { backedUp: false, skippedReason: 'Automatic backup disabled' }
  }

  const dateSlug =
    options.logicalDateStr || logicalDateFromBoundary(new Date(), appSettings.dayStartsAt)
  const lastDate = await settingsRepo.getSetting<string | null>(SETTING_AUTO_BACKUP_LAST_DATE, null)
  if (!options.force && options.trigger !== 'manual' && lastDate) {
    const daysElapsed = daysBetween(lastDate, dateSlug)
    if (daysElapsed === 0 && options.trigger !== 'day_saved') {
      return { backedUp: false, skippedReason: 'Already backed up today' }
    }
    if (daysElapsed > 0 && options.trigger !== 'day_saved') {
      if (appSettings.backupSchedule === 'weekly' && daysElapsed < 7) {
        return { backedUp: false, skippedReason: 'Weekly auto-backup not due yet' }
      }
      if (appSettings.backupSchedule === 'monthly' && daysElapsed < 30) {
        return { backedUp: false, skippedReason: 'Monthly auto-backup not due yet' }
      }
    }
  }

  const filename = `trinqle-auto-${dateSlug}.zip`
  try {
    await ensureLegacyDocumentsStoragePermission()
    const built = await buildBackupV5ZipBytes({
      includeMedia: false,
      db,
      stampLastBackupAt: false,
    })

    const encodedData = uint8ToBase64(built.bytes)
    await Filesystem.writeFile({
      directory: Directory.Documents,
      path: `${NATIVE_AUTO_BACKUP_DIR}/${filename}`,
      data: encodedData,
      encoding: undefined,
      recursive: true,
    }).catch(async () => {
      // Fallback via base64 write without encoding param
      await Filesystem.writeFile({
        directory: Directory.Documents,
        path: `${NATIVE_AUTO_BACKUP_DIR}/${filename}`,
        data: encodedData,
        recursive: true,
      })
    })
    void Encoding

    await pruneOldAutoBackups(NATIVE_AUTO_BACKUP_RETENTION)

    const now = Date.now()
    await Promise.all([
      settingsRepo.setSetting(SETTING_AUTO_BACKUP_LAST_AT, now),
      settingsRepo.setSetting(SETTING_AUTO_BACKUP_LAST_DATE, dateSlug),
      settingsRepo.setSetting(SETTING_AUTO_BACKUP_LAST_FILE, filename),
      settingsRepo.setSetting(SETTING_AUTO_BACKUP_ERROR, null),
    ])

    return { backedUp: true, filename }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Auto-backup failed'
    await settingsRepo.setSetting(SETTING_AUTO_BACKUP_ERROR, message).catch(() => {})
    return { backedUp: false, error: message }
  }
}
