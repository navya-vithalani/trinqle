import React, { useEffect, useState } from 'react'
import { InlineDropdown } from '../components/InlineDropdown'
import { Check, Eye, EyeOff, Shield } from 'lucide-react'
import {
  createSecretCredential,
  isValidPin,
  normalizeRecoveryAnswer,
  verifySecretWithThrottle,
} from '../../core/pinLock'
import { isNativeAndroid } from '../../core/native/platform'
import { syncNativeScreenSecurity } from '../../core/native/chrome'
import { updateAppSettings } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'

interface PrivacySettingsCardProps {
  showToast: (message: string) => void
}

export const PrivacySettingsCard: React.FC<PrivacySettingsCardProps> = ({ showToast }) => {
  const [pinHash] = useSetting('pinHash')
  const [pinSalt] = useSetting('pinSalt')
  const [pinLockMinutes, setPinLockMinutes] = useSetting('pinLockMinutes')
  const [pinBlockScreenshots, setPinBlockScreenshots] = useSetting('pinBlockScreenshots')
  const [pinRecoveryQuestion] = useSetting('pinRecoveryQuestion')
  const [pinRecoveryHash] = useSetting('pinRecoveryHash')
  const [pinRecoverySalt] = useSetting('pinRecoverySalt')

  const [editing, setEditing] = useState<'set' | 'change' | 'off' | null>(null)
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [pinError, setPinError] = useState('')

  const [question, setQuestion] = useState(pinRecoveryQuestion || '')
  const [answer, setAnswer] = useState('')
  const [recoveryCurrentPin, setRecoveryCurrentPin] = useState('')
  const [showAnswer, setShowAnswer] = useState(false)
  const [recoveryError, setRecoveryError] = useState('')

  useEffect(() => {
    setQuestion(pinRecoveryQuestion || '')
  }, [pinRecoveryQuestion])

  const hasPin = Boolean(pinHash && pinSalt)
  const hasRecovery = Boolean(pinRecoveryQuestion && pinRecoveryHash && pinRecoverySalt)

  const resetForm = () => {
    setEditing(null)
    setCurrentPin('')
    setNewPin('')
    setConfirmPin('')
    setPinError('')
  }

  const savePin = async () => {
    setPinError('')
    if (hasPin) {
      const check = await verifySecretWithThrottle(currentPin, 'pin')
      if (!check.ok) {
        setPinError(
          check.lockedOut
            ? `Too many incorrect tries. Try again in ${Math.ceil(check.remainingMs / 1000)}s.`
            : 'Current PIN is incorrect.'
        )
        return
      }
    }
    if (!isValidPin(newPin) || newPin !== confirmPin) {
      setPinError('Enter the same 4–8 digit PIN twice.')
      return
    }
    const credential = await createSecretCredential(newPin)
    await updateAppSettings({
      pinHash: credential.hash,
      pinSalt: credential.salt,
      pinFailCount: 0,
      pinLockedUntil: null,
    })
    resetForm()
    showToast(hasPin ? 'PIN changed' : 'PIN enabled')
  }

  const disablePin = async () => {
    setPinError('')
    const check = await verifySecretWithThrottle(currentPin, 'pin')
    if (!check.ok) {
      setPinError(
        check.lockedOut
          ? `Too many incorrect tries. Try again in ${Math.ceil(check.remainingMs / 1000)}s.`
          : 'Current PIN is incorrect.'
      )
      return
    }
    await updateAppSettings({
      pinHash: null,
      pinSalt: null,
      pinFailCount: 0,
      pinLockedUntil: null,
      pinBlockScreenshots: false,
      pinRecoveryQuestion: null,
      pinRecoveryHash: null,
      pinRecoverySalt: null,
    })
    syncNativeScreenSecurity(false)
    setAnswer('')
    setRecoveryError('')
    resetForm()
    showToast('PIN turned off')
  }

  const saveRecovery = async () => {
    setRecoveryError('')
    if (hasPin) {
      const check = await verifySecretWithThrottle(recoveryCurrentPin, 'pin')
      if (!check.ok) {
        setRecoveryError(
          check.lockedOut
            ? `Too many incorrect tries. Try again in ${Math.ceil(check.remainingMs / 1000)}s.`
            : 'Enter your current PIN before changing recovery settings.'
        )
        return
      }
    }
    const normalized = normalizeRecoveryAnswer(answer)
    if (!question.trim()) {
      setRecoveryError('Please enter a security question.')
      return
    }
    if (normalized.length < 4 || /\s/.test(normalized)) {
      setRecoveryError('Enter a single one-word answer with at least 4 characters (no spaces).')
      return
    }
    const credential = await createSecretCredential(normalized)
    await updateAppSettings({
      pinRecoveryQuestion: question.trim(),
      pinRecoveryHash: credential.hash,
      pinRecoverySalt: credential.salt,
    })
    setAnswer('')
    setRecoveryCurrentPin('')
    setRecoveryError('')
    showToast('Recovery question saved')
  }

  return (
    <section className="sticker-card p-4 space-y-3">
      <div className="flex items-center gap-2 border-b border-[var(--color-line)] pb-2">
        <Shield size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Privacy lock</h2>
      </div>
      <p className="text-xs text-[var(--color-ink-soft)]">
        The PIN locks the screen. Data on this device is not encrypted. Include regular backups in your routine.
      </p>

      <div className="flex flex-wrap gap-2">
        {!hasPin ? (
          <button
            type="button"
            onClick={() => setEditing('set')}
            className="rounded-full bg-[var(--color-accent)] px-3 py-2 text-xs font-bold text-[var(--color-on-accent,white)]"
          >
            Set PIN
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setEditing('change')}
              className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs font-bold"
            >
              Change PIN
            </button>
            <button
              type="button"
              onClick={() => setEditing('off')}
              className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs font-bold"
            >
              Turn off
            </button>
          </>
        )}
      </div>

      {hasPin && (
        <>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span>Lock after app is hidden</span>
            <InlineDropdown
              ariaLabel="Lock timing"
              value={String(pinLockMinutes)}
              align="right"
              options={[0, 1, 5, 15].map((minutes) => ({
                value: String(minutes),
                label: minutes === 0 ? 'Immediately' : `${minutes} minute${minutes === 1 ? '' : 's'}`,
              }))}
              onChange={async (val) => {
                await setPinLockMinutes(Number(val))
              }}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]"
            />
          </div>

          {isNativeAndroid() && (
            <label className="flex items-center justify-between gap-3 text-xs pt-1">
              <span className="text-[var(--color-ink)]">
                Block screenshots while PIN is on
                <span className="block text-[10px] text-[var(--color-ink-soft)]">
                  Hides app preview in Android recents and disables screenshots.
                </span>
              </span>
              <input
                type="checkbox"
                checked={Boolean(pinBlockScreenshots)}
                onChange={async (event) => {
                  const next = event.target.checked
                  await setPinBlockScreenshots(next)
                  syncNativeScreenSecurity(next)
                }}
                className="h-4 w-4 accent-[var(--color-accent)] shrink-0"
              />
            </label>
          )}

          <div className="space-y-2 border-t border-[var(--color-line)] pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[var(--color-ink)]">Recovery question</h3>
              {hasRecovery && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-accent2)]/15 text-[var(--color-accent2)] text-[10px] font-bold">
                  <Check size={10} />
                  Saved
                </span>
              )}
            </div>
            {hasPin && (
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                aria-label="Current PIN to update recovery"
                value={recoveryCurrentPin}
                onChange={(event) => {
                  setRecoveryCurrentPin(event.target.value.replace(/\D/g, ''))
                  setRecoveryError('')
                }}
                placeholder="Current PIN (required to save)"
                className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs"
              />
            )}
            <input
              aria-label="Recovery question"
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value)
                setRecoveryError('')
              }}
              placeholder="Your security question (e.g. Childhood pet name)"
              className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs"
            />
            <div className="relative">
              <input
                aria-label="Recovery answer setup"
                type={showAnswer ? 'text' : 'password'}
                value={answer}
                onChange={(event) => {
                  setAnswer(event.target.value)
                  setRecoveryError('')
                }}
                placeholder="One-word answer (4+ chars, no spaces)"
                autoComplete="off"
                className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] pl-3 pr-9 py-2 text-xs"
              />
              <button
                type="button"
                data-icon-id="pin_toggle_visibility"
                aria-label={showAnswer ? 'Hide answer' : 'Show answer'}
                onClick={() => setShowAnswer((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              >
                {showAnswer ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {recoveryError && (
              <p role="alert" className="text-xs font-semibold text-[var(--color-danger)]">
                {recoveryError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void saveRecovery()}
              className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-accent)] px-3 py-2 text-xs font-bold"
            >
              {hasRecovery ? 'Update recovery' : 'Save recovery'}
            </button>
          </div>
        </>
      )}

      {editing && (
        <div className="space-y-2 border-t border-[var(--color-line)] pt-3">
          {hasPin && (
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              aria-label="Current PIN"
              value={currentPin}
              onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, ''))}
              placeholder="Current PIN"
              className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-center tracking-widest"
            />
          )}
          {editing !== 'off' && (
            <>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                aria-label="New PIN"
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))}
                placeholder="New 4–8 digit PIN"
                className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-center tracking-widest"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                aria-label="Confirm new PIN"
                value={confirmPin}
                onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, ''))}
                placeholder="Confirm PIN"
                className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-center tracking-widest"
              />
            </>
          )}
          {pinError && (
            <p role="alert" className="text-xs font-semibold text-[var(--color-danger)]">
              {pinError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void (editing === 'off' ? disablePin() : savePin())}
              className="rounded-full bg-[var(--color-accent)] px-3 py-2 text-xs font-bold text-[var(--color-on-accent,white)]"
            >
              Save
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
