import { Directory, Filesystem } from '@capacitor/filesystem'
import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import { SettingsRepository } from '../../data/repositories'
import { buildFullBackupZipBytes } from '../fullBackup'
import { addDays, formatDate } from '../logicalDay'
import { isNativePlatform } from './platform'
import { base64ToUint8Array, uint8ArrayToBase64 } from './share'

export const NATIVE_AUTO_BACKUP_DIR = 'Trinqle'
export const MAX_NATIVE_DAILY_BACKUPS = 7
export const MAX_NATIVE_WEEKLY_BACKUPS = 4
export const NATIVE_AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000

const DAILY_PREFIX = 'trinqle_auto_daily_'
const WEEKLY_PREFIX = 'trinqle_auto_weekly_'
const DAILY_RE = /^trinqle_auto_daily_(\d{4}-\d{2}-\d{2})\.zip$/
const WEEKLY_RE = /^trinqle_auto_weekly_(\d{4}-\d{2}-\d{2})\.zip$/

export const SETTING_AUTO_BACKUP_ENABLED = 'native_auto_backup_enabled'
export const SETTING_AUTO_BACKUP_LAST_AT = 'native_auto_backup_last_at'
export const SETTING_AUTO_BACKUP_LAST_DATE = 'native_auto_backup_last_date'
export const SETTING_AUTO_BACKUP_LAST_FILE = 'native_auto_backup_last_file'
export const SETTING_AUTO_BACKUP_ERROR = 'native_auto_backup_error'

export type NativeAutoBackupTrigger = 'day_saved' | 'app_open' | 'manual'

export interface NativeFilesystemFileInfo {
  name: string
  size?: number
  mtime?: number
}

export interface NativeFilesystemAdapter {
  mkdir: (path: string) => Promise<void>
  writeBase64File: (path: string, base64: string) => Promise<void>
  readBase64File: (path: string) => Promise<string>
  readdir: (path: string) => Promise<NativeFilesystemFileInfo[]>
  deleteFile: (path: string) => Promise<void>
}

export interface NativeAutoBackupStatus {
  supported: boolean
  enabled: boolean
  lastAutoBackupAt: number | null
  lastAutoBackupDate: string | null
  lastAutoBackupFile: string | null
  lastError: string | null
  folderLabel: string
}

export interface NativeAutoBackupFileEntry {
  filename: string
  kind: 'daily' | 'weekly'
  dateStr: string
  sizeBytes?: number
  mtime?: number
}

function createCapacitorDocumentsFs(): NativeFilesystemAdapter {
  return {
    async mkdir(path: string) {
      try {
        await Filesystem.mkdir({
          path,
          directory: Directory.Documents,
          recursive: true,
        })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
        if (!msg.includes('exist')) {
          throw err
        }
      }
    },
    async writeBase64File(path: string, base64: string) {
      await Filesystem.writeFile({
        path,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      })
    },
    async readBase64File(path: string) {
      const res = await Filesystem.readFile({
        path,
        directory: Directory.Documents,
      })
      if (typeof res.data === 'string') {
        return res.data
      }
      const bytes = new Uint8Array(await res.data.arrayBuffer())
      return uint8ArrayToBase64(bytes)
    },
    async readdir(path: string) {
      try {
        const res = await Filesystem.readdir({
          path,
          directory: Directory.Documents,
        })
        return res.files.map((f) => ({
          name: f.name,
          size: typeof f.size === 'number' ? f.size : undefined,
          mtime: typeof f.mtime === 'number' ? f.mtime : undefined,
        }))
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
        if (msg.includes('not exist') || msg.includes('does not exist') || msg.includes('no such')) {
          return []
        }
        throw err
      }
    },
    async deleteFile(path: string) {
      await Filesystem.deleteFile({
        path,
        directory: Directory.Documents,
      })
    },
  }
}

/**
 * Returns the Monday YYYY-MM-DD date string for the local calendar date `dateStr`.
 */
export function getWeekStartKey(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr
  const [y, m, d] = dateStr.split('-').map(Number)
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const offsetFromMonday = (utcDay + 6) % 7
  return addDays(dateStr, -offsetFromMonday)
}

/**
 * Computes which auto-backup filenames should be pruned to retain at most
 * `maxDaily` daily backups and `maxWeekly` weekly backups (newest first).
 */
export function planAutoBackupRotation(
  filenames: string[],
  maxDaily: number = MAX_NATIVE_DAILY_BACKUPS,
  maxWeekly: number = MAX_NATIVE_WEEKLY_BACKUPS
): string[] {
  const daily = filenames
    .filter((n) => DAILY_RE.test(n))
    .sort((a, b) => b.localeCompare(a))
  const weekly = filenames
    .filter((n) => WEEKLY_RE.test(n))
    .sort((a, b) => b.localeCompare(a))

  const toDelete: string[] = []
  if (daily.length > maxDaily) {
    toDelete.push(...daily.slice(maxDaily))
  }
  if (weekly.length > maxWeekly) {
    toDelete.push(...weekly.slice(maxWeekly))
  }
  return toDelete
}

export async function getNativeAutoBackupStatus(
  db: TrinqleDB = defaultDb,
  supportedOverride?: boolean
): Promise<NativeAutoBackupStatus> {
  const supported = supportedOverride ?? isNativePlatform()
  const repo = new SettingsRepository(db)
  const [enabledRaw, lastAtRaw, lastDateRaw, lastFileRaw, errorRaw] = await Promise.all([
    repo.getSetting(SETTING_AUTO_BACKUP_ENABLED),
    repo.getSetting(SETTING_AUTO_BACKUP_LAST_AT),
    repo.getSetting(SETTING_AUTO_BACKUP_LAST_DATE),
    repo.getSetting(SETTING_AUTO_BACKUP_LAST_FILE),
    repo.getSetting(SETTING_AUTO_BACKUP_ERROR),
  ])

  return {
    supported,
    enabled: typeof enabledRaw === 'boolean' ? enabledRaw : true,
    lastAutoBackupAt: typeof lastAtRaw === 'number' && lastAtRaw > 0 ? lastAtRaw : null,
    lastAutoBackupDate: typeof lastDateRaw === 'string' && lastDateRaw ? lastDateRaw : null,
    lastAutoBackupFile: typeof lastFileRaw === 'string' && lastFileRaw ? lastFileRaw : null,
    lastError: typeof errorRaw === 'string' && errorRaw.trim() ? errorRaw : null,
    folderLabel: `Documents/${NATIVE_AUTO_BACKUP_DIR}/`,
  }
}

export async function setNativeAutoBackupEnabled(
  enabled: boolean,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const repo = new SettingsRepository(db)
  await repo.setSetting(SETTING_AUTO_BACKUP_ENABLED, enabled)
}

let activeBackupPromise: Promise<{
  ran: boolean
  skippedReason?: string
  filename?: string
  error?: string
}> | null = null

/**
 * Runs a verified full backup into Documents/Trinqle/ with 7-daily + 4-weekly rotation.
 * Safe against concurrent triggers; records status and any failure for BackupDataCard.
 */
export async function runNativeAutoBackup(
  trigger: NativeAutoBackupTrigger,
  options?: {
    db?: TrinqleDB
    fs?: NativeFilesystemAdapter
    nowMs?: number
    forceSupported?: boolean
  }
): Promise<{ ran: boolean; skippedReason?: string; filename?: string; error?: string }> {
  const isDefaultRun = !options?.fs && !options?.db && options?.forceSupported === undefined
  if (isDefaultRun && activeBackupPromise) {
    return activeBackupPromise
  }

  const execute = async () => {
    const db = options?.db ?? defaultDb
    const supported = options?.forceSupported ?? isNativePlatform()
    if (!supported) {
      return { ran: false, skippedReason: 'not_native' }
    }

    const fs = options?.fs ?? createCapacitorDocumentsFs()
    const nowMs = options?.nowMs ?? Date.now()
    const repo = new SettingsRepository(db)

    const status = await getNativeAutoBackupStatus(db, supported)
    if (!status.enabled && trigger !== 'manual') {
      return { ran: false, skippedReason: 'disabled' }
    }

    const todayStr = formatDate(new Date(nowMs))

    if (trigger === 'day_saved') {
      if (status.lastAutoBackupDate === todayStr && !status.lastError) {
        return { ran: false, skippedReason: 'already_backed_up_today' }
      }
    } else if (trigger === 'app_open') {
      if (
        status.lastAutoBackupAt !== null &&
        nowMs - status.lastAutoBackupAt < NATIVE_AUTO_BACKUP_INTERVAL_MS &&
        !status.lastError
      ) {
        return { ran: false, skippedReason: 'within_24h_window' }
      }
    }

    const [daysCount, chaptersCount] = await Promise.all([
      db.days.filter((d) => !d.deletedAt).count(),
      db.chapters.filter((c) => !c.deletedAt).count(),
    ])
    if (daysCount === 0 && chaptersCount === 0 && trigger !== 'manual') {
      return { ran: false, skippedReason: 'empty_database' }
    }

    try {
      const { zipBytes } = await buildFullBackupZipBytes(db)
      const base64 = uint8ArrayToBase64(zipBytes)

      await fs.mkdir(NATIVE_AUTO_BACKUP_DIR)

      const dailyFilename = `${DAILY_PREFIX}${todayStr}.zip`
      await fs.writeBase64File(`${NATIVE_AUTO_BACKUP_DIR}/${dailyFilename}`, base64)

      const weekKey = getWeekStartKey(todayStr)
      const weeklyFilename = `${WEEKLY_PREFIX}${weekKey}.zip`
      const existingBefore = await fs.readdir(NATIVE_AUTO_BACKUP_DIR)
      const hasThisWeek = existingBefore.some((f) => f.name === weeklyFilename)
      if (!hasThisWeek) {
        await fs.writeBase64File(`${NATIVE_AUTO_BACKUP_DIR}/${weeklyFilename}`, base64)
      }

      const existingAfter = await fs.readdir(NATIVE_AUTO_BACKUP_DIR)
      const toDelete = planAutoBackupRotation(existingAfter.map((f) => f.name))
      for (const stale of toDelete) {
        try {
          await fs.deleteFile(`${NATIVE_AUTO_BACKUP_DIR}/${stale}`)
        } catch {
          // Best-effort rotation cleanup
        }
      }

      await Promise.all([
        repo.setSetting(SETTING_AUTO_BACKUP_LAST_AT, nowMs),
        repo.setSetting(SETTING_AUTO_BACKUP_LAST_DATE, todayStr),
        repo.setSetting(SETTING_AUTO_BACKUP_LAST_FILE, dailyFilename),
        repo.setSetting(SETTING_AUTO_BACKUP_ERROR, null),
        repo.setSetting('last_backup_timestamp', nowMs),
      ])

      return { ran: true, filename: dailyFilename }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Automatic backup failed'
      await repo.setSetting(SETTING_AUTO_BACKUP_ERROR, message).catch(() => {})
      return { ran: false, error: message }
    }
  }

  if (!isDefaultRun) {
    return execute()
  }

  activeBackupPromise = execute().finally(() => {
    activeBackupPromise = null
  })
  return activeBackupPromise
}

/**
 * Lists automatic backup ZIPs visible to this app inside Documents/Trinqle/, newest first.
 */
export async function listNativeAutoBackups(
  fs: NativeFilesystemAdapter = createCapacitorDocumentsFs(),
  supportedOverride?: boolean
): Promise<NativeAutoBackupFileEntry[]> {
  if (!(supportedOverride ?? isNativePlatform())) return []
  const entries = await fs.readdir(NATIVE_AUTO_BACKUP_DIR)
  const parsed: NativeAutoBackupFileEntry[] = []

  for (const entry of entries) {
    const dailyMatch = entry.name.match(DAILY_RE)
    if (dailyMatch) {
      parsed.push({
        filename: entry.name,
        kind: 'daily',
        dateStr: dailyMatch[1],
        sizeBytes: entry.size,
        mtime: entry.mtime,
      })
      continue
    }
    const weeklyMatch = entry.name.match(WEEKLY_RE)
    if (weeklyMatch) {
      parsed.push({
        filename: entry.name,
        kind: 'weekly',
        dateStr: weeklyMatch[1],
        sizeBytes: entry.size,
        mtime: entry.mtime,
      })
    }
  }

  return parsed.sort((a, b) => {
    if (a.dateStr !== b.dateStr) return b.dateStr.localeCompare(a.dateStr)
    if (a.kind !== b.kind) return a.kind === 'daily' ? -1 : 1
    return b.filename.localeCompare(a.filename)
  })
}

export async function readNativeAutoBackupBytes(
  filename: string,
  fs: NativeFilesystemAdapter = createCapacitorDocumentsFs()
): Promise<Uint8Array> {
  if (!DAILY_RE.test(filename) && !WEEKLY_RE.test(filename)) {
    throw new Error('Invalid automatic backup filename')
  }
  const base64 = await fs.readBase64File(`${NATIVE_AUTO_BACKUP_DIR}/${filename}`)
  return base64ToUint8Array(base64)
}
