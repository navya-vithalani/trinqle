import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import { SettingsRepository } from '../../data/repositories'
import { isNativePlatform } from './platform'

export const NATIVE_AUTO_BACKUP_DIR = 'Trinqle'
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

export async function runNativeAutoBackup(
  _options: {
    trigger?: NativeAutoBackupTrigger
    db?: TrinqleDB
    logicalDateStr?: string
    force?: boolean
  } = {}
): Promise<{ backedUp: boolean; skippedReason?: string; filename?: string; error?: string }> {
  // Placeholder until phase 2 (Backup v5)
  return { backedUp: false, skippedReason: 'Placeholder until phase 2' }
}
