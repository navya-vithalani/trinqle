import React, { useEffect, useRef, useState } from 'react'
import { Delete, Eye, EyeOff, LockKeyhole, RotateCcw } from 'lucide-react'
import type { AppSettings } from '../../core/settings'
import { triggerHapticIfEnabled, updateAppSettings } from '../../core/settings'
import {
  createSecretCredential,
  normalizeRecoveryAnswer,
  verifySecretWithThrottle,
} from '../../core/pinLock'
import { deleteAllData } from '../../data/reset'
import { CharacterStage } from '../components/CharacterStage'

interface PinLockScreenProps {
  settings: AppSettings
  onUnlock: () => void
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Backspace'] as const

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ settings, onUnlock }) => {
  const [mode, setMode] = useState<'pin' | 'recovery' | 'reset-pin'>('pin')
  const [pin, setPin] = useState('')
  const [answer, setAnswer] = useState('')
  const [showAnswer, setShowAnswer] = useState(false)
  const [newPin, setNewPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [resetModalOpen, setResetModalOpen] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')
  const [resetBusy, setResetBusy] = useState(false)

  const remainingMs = Math.max(0, (settings.pinLockedUntil ?? 0) - now)
  const hasRecovery = Boolean(
    settings.pinRecoveryQuestion && settings.pinRecoveryHash && settings.pinRecoverySalt
  )

  useEffect(() => {
    if (remainingMs <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(remainingMs, 1000))
    return () => window.clearTimeout(timer)
  }, [remainingMs])

  const handlePinSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (busy || remainingMs > 0 || pin.length < 4) return
    setBusy(true)
    setError('')
    try {
      const res = await verifySecretWithThrottle(pin, 'pin')
      if (res.ok) {
        setPin('')
        onUnlock()
      } else {
        setPin('')
        setNow(Date.now())
        setError(
          res.lockedOut
            ? `Too many tries. Try again in ${Math.ceil(res.remainingMs / 1000)} seconds.`
            : 'That PIN did not match. Try again.'
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify PIN right now.')
    } finally {
      setBusy(false)
    }
  }

  const handleRecoverySubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || remainingMs > 0) return
    const normalized = normalizeRecoveryAnswer(answer)
    if (!normalized) {
      setError('Enter your recovery answer.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await verifySecretWithThrottle(normalized, 'recovery')
      if (res.ok) {
        setAnswer('')
        setPin('')
        setNewPin('')
        setMode('reset-pin')
      } else {
        setAnswer('')
        setNow(Date.now())
        setError(
          res.lockedOut
            ? `Too many tries. Try again in ${Math.ceil(res.remainingMs / 1000)} seconds.`
            : 'That answer did not match. Try again.'
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check recovery answer right now.')
    } finally {
      setBusy(false)
    }
  }

  const handleSetNewPin = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (busy) return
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
      setNewPin('')
      onUnlock()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save new PIN right now.')
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmResetApp = async () => {
    if (resetConfirmText.trim() !== 'RESET' || resetBusy) return
    setResetBusy(true)
    try {
      await deleteAllData('DELETE', undefined, { skipSnapshot: true, wipeSnapshots: true })
      window.location.reload()
    } catch (err) {
      setResetBusy(false)
      setResetModalOpen(false)
      setError(err instanceof Error ? err.message : 'Failed to reset app data.')
    }
  }

  const handleKeypadPress = (
    key: (typeof KEYPAD_KEYS)[number],
    activeValue: string,
    setValue: React.Dispatch<React.SetStateAction<string>>
  ) => {
    if (busy || (mode === 'pin' && remainingMs > 0)) return
    triggerHapticIfEnabled(12, 'tick')
    setError('')
    if (key === 'Clear') {
      setValue('')
      return
    }
    if (key === 'Backspace') {
      setValue((prev) => prev.slice(0, -1))
      return
    }
    if (activeValue.length < 8) {
      setValue((prev) => prev + key)
    }
  }

  const submitHandlersRef = useRef<{ pin: () => void; resetPin: () => void }>({
    pin: () => {},
    resetPin: () => {},
  })
  submitHandlersRef.current = {
    pin: () => {
      void handlePinSubmit()
    },
    resetPin: () => {
      void handleSetNewPin()
    },
  }

  // Hardware keyboard convenience for numeric keypad modes
  useEffect(() => {
    if (mode === 'recovery' || resetModalOpen || busy || remainingMs > 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }
      if (/^\d$/.test(e.key)) {
        e.preventDefault()
        if (mode === 'pin') {
          setError('')
          setPin((prev) => (prev.length < 8 ? prev + e.key : prev))
        } else {
          setError('')
          setNewPin((prev) => (prev.length < 8 ? prev + e.key : prev))
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        if (mode === 'pin') setPin((prev) => prev.slice(0, -1))
        else setNewPin((prev) => prev.slice(0, -1))
      } else if (e.key === 'Enter') {
        if (mode === 'pin' && pin.length >= 4) submitHandlersRef.current.pin()
        if (mode === 'reset-pin' && newPin.length >= 4) submitHandlersRef.current.resetPin()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, resetModalOpen, busy, remainingMs, pin.length, newPin.length])

  const renderKeypad = (
    activeValue: string,
    setValue: React.Dispatch<React.SetStateAction<string>>,
    disabled: boolean
  ) => (
    <div className="space-y-3">
      {/* PIN Dot Indicators + accessible hidden input fallback */}
      <div
        className="flex items-center justify-center gap-2 py-2"
        aria-label={`${activeValue.length} digits entered`}
      >
        {Array.from({ length: Math.max(4, activeValue.length) }, (_, idx) => {
          const filled = idx < activeValue.length
          return (
            <span
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border-2 transition-all ${
                filled
                  ? 'bg-[var(--color-accent)] border-[var(--color-accent)] scale-110'
                  : 'bg-[var(--color-bg)] border-[var(--color-line)]'
              }`}
            />
          )
        })}
      </div>

      {/* Tactile Numeric Lock Keypad */}
      <div className="grid grid-cols-3 gap-2.5 max-w-[260px] mx-auto" role="group" aria-label="PIN keypad">
        {KEYPAD_KEYS.map((key) => {
          const isAction = key === 'Clear' || key === 'Backspace'
          return (
            <button
              key={key}
              type="button"
              disabled={disabled || (key === 'Backspace' && activeValue.length === 0) || (key === 'Clear' && activeValue.length === 0)}
              data-icon-id={
                key === 'Backspace' ? 'pin_delete_digit' : key === 'Clear' ? 'pin_clear_digits' : undefined
              }
              aria-label={key === 'Backspace' ? 'Delete digit' : key === 'Clear' ? 'Clear PIN' : `Digit ${key}`}
              onClick={() => handleKeypadPress(key, activeValue, setValue)}
              className={`h-12 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] font-bold transition-transform active:scale-95 disabled:opacity-40 flex items-center justify-center ${
                isAction
                  ? 'bg-[var(--color-bg)] text-xs text-[var(--color-ink-soft)]'
                  : 'bg-[var(--color-surface)] text-lg text-[var(--color-ink)] hover:border-[var(--color-accent)] shadow-xs'
              }`}
            >
              {key === 'Backspace' ? <Delete size={17} /> : key}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[var(--color-bg)]">
      <section className="w-full max-w-sm sticker-card p-5 space-y-4 text-center">
        <div className="mx-auto w-20">
          <CharacterStage characterId={settings.characterId} ambientMood="sleepy" compact />
        </div>

        <div className="space-y-1">
          <LockKeyhole className="mx-auto text-[var(--color-accent)]" size={20} />
          <h1 className="text-base font-bold text-[var(--color-ink)]">Trinqle is locked</h1>
          <p className="text-[11px] text-[var(--color-ink-soft)]">
            This PIN is a privacy screen, not encryption.
          </p>
        </div>

        {remainingMs > 0 && (
          <p role="status" className="text-xs font-semibold text-[var(--color-warn)]">
            Too many tries. Try again in {Math.ceil(remainingMs / 1000)} seconds.
          </p>
        )}

        {mode === 'pin' && (
          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-3">
            {renderKeypad(pin, setPin, busy || remainingMs > 0)}

            <button
              type="submit"
              disabled={busy || pin.length < 4 || remainingMs > 0}
              className="w-full rounded-full bg-[var(--color-accent)] px-4 py-2.5 text-sm font-bold text-[var(--color-on-accent,white)] disabled:opacity-45 active:scale-95 transition-transform"
            >
              {busy ? 'Checking...' : 'Unlock'}
            </button>

            {hasRecovery && (
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setMode('recovery')
                }}
                className="text-xs font-semibold text-[var(--color-accent)] underline"
              >
                Forgot PIN?
              </button>
            )}
          </form>
        )}

        {mode === 'recovery' && (
          <form onSubmit={(e) => void handleRecoverySubmit(e)} className="space-y-3">
            <div className="p-3 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] text-left space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
                Security question
              </span>
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                {settings.pinRecoveryQuestion}
              </p>
            </div>

            <div className="relative">
              <input
                autoFocus
                type={showAnswer ? 'text' : 'password'}
                autoComplete="off"
                aria-label="Recovery answer"
                placeholder="One-word answer..."
                value={answer}
                onChange={(event) => {
                  setAnswer(event.target.value)
                  setError('')
                }}
                className="w-full rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] pl-3 pr-9 py-2.5 text-xs text-[var(--color-ink)]"
              />
              <button
                type="button"
                data-icon-id="pin_toggle_visibility"
                aria-label={showAnswer ? 'Hide answer' : 'Show answer'}
                onClick={() => setShowAnswer((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              >
                {showAnswer ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || remainingMs > 0 || !answer.trim()}
              className="w-full rounded-full bg-[var(--color-accent)] px-4 py-2.5 text-sm font-bold text-[var(--color-on-accent,white)] disabled:opacity-45"
            >
              {busy ? 'Verifying...' : 'Verify answer'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError('')
                setAnswer('')
                setMode('pin')
              }}
              className="text-xs font-semibold text-[var(--color-ink-soft)] underline"
            >
              Back to keypad
            </button>
          </form>
        )}

        {mode === 'reset-pin' && (
          <form onSubmit={(e) => void handleSetNewPin(e)} className="space-y-3">
            <p className="text-xs font-semibold text-[var(--color-ink)]">
              Answer verified. Choose a new 4–8 digit PIN.
            </p>
            {renderKeypad(newPin, setNewPin, busy)}
            <button
              type="submit"
              disabled={busy || newPin.length < 4}
              className="w-full rounded-full bg-[var(--color-accent)] px-4 py-2.5 text-sm font-bold text-[var(--color-on-accent,white)] disabled:opacity-45"
            >
              {busy ? 'Saving...' : 'Set new PIN and unlock'}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="text-xs font-semibold text-[var(--color-danger)]">
            {error}
          </p>
        )}

        <div className="pt-2 border-t border-[var(--color-line)] space-y-1.5">
          <button
            type="button"
            onClick={() => {
              setResetConfirmText('')
              setResetModalOpen(true)
            }}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)] underline"
          >
            <RotateCcw size={12} />
            Reset the app (erases local data)
          </button>
          <p className="text-[10px] leading-relaxed text-[var(--color-ink-soft)]">
            If you reset, you can restore a backup afterward. Your writing stays on this device unless you export it.
          </p>
        </div>
      </section>

      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm app data reset"
            className="w-full max-w-sm bg-[var(--color-surface)] border-2 border-[var(--color-danger)]/50 rounded-[var(--radius-l)] p-5 space-y-3 shadow-2xl text-left"
          >
            <h2 className="text-sm font-extrabold text-[var(--color-danger)]">
              Erase all local data?
            </h2>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              This permanently removes all chapters, daily entries, photos, custom libraries, and settings on this device. You can restore from a backup ZIP afterward. Type{' '}
              <strong className="text-[var(--color-danger)]">RESET</strong> to confirm.
            </p>
            <input
              type="text"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder="Type RESET"
              aria-label="Type RESET to confirm"
              className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-danger)]/45 bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
            />
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => {
                  setResetModalOpen(false)
                  setResetConfirmText('')
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetConfirmText.trim() !== 'RESET' || resetBusy}
                onClick={() => void handleConfirmResetApp()}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-danger,white)] text-xs font-bold disabled:opacity-40"
              >
                {resetBusy ? 'Resetting...' : 'Reset app'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
