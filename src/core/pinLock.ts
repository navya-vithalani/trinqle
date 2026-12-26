import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { SETTING_DB_KEYS, notifySettingsChanged } from './settings'

const PBKDF2_ITERATIONS = 210_000
const HASH_BITS = 256

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null
  const bytes = new Uint8Array(value.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

async function deriveSecretHash(secret: string, salt: Uint8Array): Promise<Uint8Array> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('PIN security requires a secure context (HTTPS or localhost).')
  }
  const saltCopy = new Uint8Array(new ArrayBuffer(salt.byteLength))
  saltCopy.set(salt)
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltCopy.buffer, iterations: PBKDF2_ITERATIONS },
    material,
    HASH_BITS
  )
  return new Uint8Array(bits)
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin)
}

export function normalizeRecoveryAnswer(answer: string): string {
  return answer.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export async function createSecretCredential(secret: string): Promise<{
  hash: string
  salt: string
}> {
  if (!secret) throw new Error('Secret cannot be empty')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await deriveSecretHash(secret, salt)
  return { hash: bytesToHex(hash), salt: bytesToHex(salt) }
}

export async function verifySecretCredential(
  secret: string,
  hash: string | null,
  salt: string | null
): Promise<boolean> {
  if (!hash || !salt) return false
  const expected = hexToBytes(hash)
  const saltBytes = hexToBytes(salt)
  if (!expected || !saltBytes) return false
  const actual = await deriveSecretHash(secret, saltBytes)
  if (actual.length !== expected.length) return false
  let mismatch = 0
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i]
  return mismatch === 0
}

export function getThrottleDelayMs(failureCount: number): number {
  if (failureCount < 5) return 0
  return Math.min(30_000 * 2 ** (failureCount - 5), 24 * 60 * 60 * 1000)
}

export interface ThrottledCredentialCheckResult {
  ok: boolean
  lockedOut: boolean
  remainingMs: number
  failCount: number
}

export async function verifySecretWithThrottle(
  secret: string,
  kind: 'pin' | 'recovery',
  db: TrinqleDB = defaultDb
): Promise<ThrottledCredentialCheckResult> {
  const [hashRow, saltRow, failRow, lockedRow] = await Promise.all([
    db.settings.get(kind === 'pin' ? SETTING_DB_KEYS.pinHash : SETTING_DB_KEYS.pinRecoveryHash),
    db.settings.get(kind === 'pin' ? SETTING_DB_KEYS.pinSalt : SETTING_DB_KEYS.pinRecoverySalt),
    db.settings.get(SETTING_DB_KEYS.pinFailCount),
    db.settings.get(SETTING_DB_KEYS.pinLockedUntil),
  ])

  const now = Date.now()
  const currentFailCount =
    typeof failRow?.value === 'number' && Number.isFinite(failRow.value) && failRow.value >= 0
      ? Math.floor(failRow.value)
      : 0
  const lockedUntil =
    typeof lockedRow?.value === 'number' && Number.isFinite(lockedRow.value) ? lockedRow.value : 0
  if (lockedUntil > now) {
    return {
      ok: false,
      lockedOut: true,
      remainingMs: lockedUntil - now,
      failCount: currentFailCount,
    }
  }

  const hash = typeof hashRow?.value === 'string' ? hashRow.value : null
  const salt = typeof saltRow?.value === 'string' ? saltRow.value : null
  const ok = await verifySecretCredential(secret, hash, salt)

  if (ok) {
    await db.settings.bulkPut([
      { key: SETTING_DB_KEYS.pinFailCount, value: 0 },
      { key: SETTING_DB_KEYS.pinLockedUntil, value: null },
    ])
    notifySettingsChanged()
    return { ok: true, lockedOut: false, remainingMs: 0, failCount: 0 }
  }

  const nextFailCount = currentFailCount + 1
  const delay = getThrottleDelayMs(nextFailCount)
  const nextLockedUntil = delay > 0 ? Date.now() + delay : null
  await db.settings.bulkPut([
    { key: SETTING_DB_KEYS.pinFailCount, value: nextFailCount },
    { key: SETTING_DB_KEYS.pinLockedUntil, value: nextLockedUntil },
  ])
  notifySettingsChanged()

  return {
    ok: false,
    lockedOut: delay > 0,
    remainingMs: delay,
    failCount: nextFailCount,
  }
}
