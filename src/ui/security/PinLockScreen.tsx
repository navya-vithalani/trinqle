import React, { useEffect, useState } from 'react'
import { LockKeyhole, RotateCcw } from 'lucide-react'
import type { AppSettings } from '../../core/settings'
import { updateAppSettings } from '../../core/settings'
import { createSecretCredential, getThrottleDelayMs, normalizeRecoveryAnswer, verifySecretCredential } from '../../core/pinLock'
import { deleteAllData } from '../../data/reset'
import { CharacterStage } from '../components/CharacterStage'

interface PinLockScreenProps {
  settings: AppSettings
  onUnlock: () => void
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ settings, onUnlock }) => {
  const [mode, setMode] = useState<'pin' | 'recovery' | 'reset-pin'>('pin')
  const [pin, setPin] = useState('')
  const [answer, setAnswer] = useState('')
  const [newPin, setNewPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const remainingMs = Math.max(0, (settings.pinLockedUntil ?? 0) - now)

  useEffect(() => {
    if (remainingMs <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(remainingMs, 1000))
    return () => window.clearTimeout(timer)
  }, [remainingMs])

  const recordFailure = async () => {
    const count = settings.pinFailCount + 1
    const delay = getThrottleDelayMs(count)
    await updateAppSettings({
      pinFailCount: count,
      pinLockedUntil: delay > 0 ? Date.now() + delay : null,
    })
  }

  const handlePinSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || remainingMs > 0) return
    setBusy(true)
    setError('')
    try {
      if (await verifySecretCredential(pin, settings.pinHash, settings.pinSalt)) {
        await updateAppSettings({ pinFailCount: 0, pinLockedUntil: null })
        setPin('')
        onUnlock()
      } else {
        await recordFailure()
        setPin('')
        setError('That PIN did not match. Try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRecoverySubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || remainingMs > 0) return
    setBusy(true)
    setError('')
    try {
      const normalized = normalizeRecoveryAnswer(answer)
      if (
        await verifySecretCredential(
          normalized,
          settings.pinRecoveryHash,
          settings.pinRecoverySalt
        )
      ) {
        await updateAppSettings({ pinFailCount: 0, pinLockedUntil: null })
        setMode('reset-pin')
      } else {
        await recordFailure()
        setAnswer('')
        setError('That answer did not match. Try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSetNewPin = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!/^\d{4,8}$/.test(newPin)) {
      setError('Choose a PIN with 4 to 8 digits.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const credential = await createSecretCredential(newPin)
      await updateAppSettings({
        pinHash: credential.hash,
        pinSalt: credential.salt,
        pinFailCount: 0,
        pinLockedUntil: null,
      })
      onUnlock()
    } finally {
      setBusy(false)
    }
  }

  const handleResetApp = async () => {
    if (!window.confirm('Reset this app and erase all local data? Restore a backup afterward.')) {
      return
    }
    await deleteAllData('DELETE')
    window.location.reload()
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-5 bg-[var(--color-bg)]">
      <section className="w-full max-w-sm sticker-card p-6 space-y-4 text-center">
        <div className="mx-auto w-28">
          <CharacterStage characterId={settings.characterId} ambientMood="sleepy" />
        </div>
        <div className="space-y-1">
          <LockKeyhole className="mx-auto text-[var(--color-accent)]" size={22} />
          <h1 className="text-lg font-bold text-[var(--color-ink)]">Trinqle is locked</h1>
          <p className="text-xs text-[var(--color-ink-soft)]">
            This PIN is a privacy screen, not encryption.
          </p>
        </div>

        {mode === 'pin' && (
          <form onSubmit={handlePinSubmit} className="space-y-3">
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={8}
              pattern="[0-9]*"
              aria-label="PIN"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
              className="w-full rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-center text-2xl tracking-[0.5em]"
            />
            {remainingMs > 0 && (
              <p role="status" className="text-xs text-[var(--color-warn)]">
                Try again in {Math.ceil(remainingMs / 1000)} seconds.
              </p>
            )}
            <button
              type="submit"
              disabled={busy || pin.length < 4 || remainingMs > 0}
              className="w-full rounded-full bg-[var(--color-accent)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              Unlock
            </button>
            {settings.pinRecoveryQuestion && (
              <button type="button" onClick={() => setMode('recovery')} className="text-xs underline">
                Forgot PIN?
              </button>
            )}
          </form>
        )}

        {mode === 'recovery' && (
          <form onSubmit={handleRecoverySubmit} className="space-y-3">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              {settings.pinRecoveryQuestion}
            </p>
            <input
              autoFocus
              type="password"
              autoComplete="off"
              aria-label="Recovery answer"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              className="w-full rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] p-3"
            />
            <button type="submit" disabled={busy || remainingMs > 0} className="w-full rounded-full bg-[var(--color-accent)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              Verify answer
            </button>
            <button type="button" onClick={() => setMode('pin')} className="text-xs underline">
              Back to PIN
            </button>
          </form>
        )}

        {mode === 'reset-pin' && (
          <form onSubmit={handleSetNewPin} className="space-y-3">
            <p className="text-xs text-[var(--color-ink-soft)]">Choose a new 4–8 digit PIN.</p>
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              maxLength={8}
              aria-label="New PIN"
              value={newPin}
              onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))}
              className="w-full rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-center text-xl tracking-[0.5em]"
            />
            <button type="submit" disabled={busy || newPin.length < 4} className="w-full rounded-full bg-[var(--color-accent)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              Set new PIN and unlock
            </button>
          </form>
        )}

        {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}

        <button
          type="button"
          onClick={handleResetApp}
          className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)] underline"
        >
          <RotateCcw size={12} />
          Reset the app (erases local data)
        </button>
        <p className="text-[10px] leading-relaxed text-[var(--color-ink-soft)]">
          If you reset, you can restore a backup afterward. Your writing stays on this device unless you export it.
        </p>
      </section>
    </main>
  )
}
