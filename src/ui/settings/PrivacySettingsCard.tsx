import React, { useEffect, useState } from 'react'
import { Shield } from 'lucide-react'
import { createSecretCredential, isValidPin, normalizeRecoveryAnswer, verifySecretCredential } from '../../core/pinLock'
import { updateAppSettings } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'

interface PrivacySettingsCardProps {
  showToast: (message: string) => void
}

export const PrivacySettingsCard: React.FC<PrivacySettingsCardProps> = ({ showToast }) => {
  const [pinHash, setPinHash] = useSetting('pinHash')
  const [pinSalt, setPinSalt] = useSetting('pinSalt')
  const [pinLockMinutes, setPinLockMinutes] = useSetting('pinLockMinutes')
  const [pinRecoveryQuestion, setPinRecoveryQuestion] = useSetting('pinRecoveryQuestion')
  const [, setPinRecoveryHash] = useSetting('pinRecoveryHash')
  const [, setPinRecoverySalt] = useSetting('pinRecoverySalt')
  const [editing, setEditing] = useState<'set' | 'change' | 'off' | null>(null)
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [question, setQuestion] = useState(pinRecoveryQuestion || '')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setQuestion(pinRecoveryQuestion || '')
  }, [pinRecoveryQuestion])

  const hasPin = Boolean(pinHash && pinSalt)
  const resetForm = () => {
    setEditing(null)
    setCurrentPin('')
    setNewPin('')
    setConfirmPin('')
    setError('')
  }

  const savePin = async () => {
    setError('')
    if (hasPin && !(await verifySecretCredential(currentPin, pinHash, pinSalt))) {
      setError('Current PIN is incorrect.')
      return
    }
    if (!isValidPin(newPin) || newPin !== confirmPin) {
      setError('Enter the same 4–8 digit PIN twice.')
      return
    }
    const credential = await createSecretCredential(newPin)
    await updateAppSettings({
      pinHash: credential.hash,
      pinSalt: credential.salt,
      pinFailCount: 0,
      pinLockedUntil: null,
    })
    setPinHash(credential.hash)
    setPinSalt(credential.salt)
    resetForm()
    showToast(hasPin ? 'PIN changed' : 'PIN enabled')
  }

  const disablePin = async () => {
    setError('')
    if (!(await verifySecretCredential(currentPin, pinHash, pinSalt))) {
      setError('Current PIN is incorrect.')
      return
    }
    await updateAppSettings({
      pinHash: null,
      pinSalt: null,
      pinFailCount: 0,
      pinLockedUntil: null,
      pinRecoveryQuestion: null,
      pinRecoveryHash: null,
      pinRecoverySalt: null,
    })
    setPinHash(null)
    setPinSalt(null)
    setPinRecoveryQuestion(null)
    setPinRecoveryHash(null)
    setPinRecoverySalt(null)
    resetForm()
    showToast('PIN turned off')
  }

  const saveRecovery = async () => {
    const normalized = normalizeRecoveryAnswer(answer)
    if (!question.trim() || normalized.length < 4 || /\s/.test(normalized)) {
      setError('Add a question and a one-word answer of at least 4 characters.')
      return
    }
    const credential = await createSecretCredential(normalized)
    await updateAppSettings({
      pinRecoveryQuestion: question.trim(),
      pinRecoveryHash: credential.hash,
      pinRecoverySalt: credential.salt,
    })
    setPinRecoveryQuestion(question.trim())
    setPinRecoveryHash(credential.hash)
    setPinRecoverySalt(credential.salt)
    setAnswer('')
    setError('')
    showToast('Recovery question saved')
  }

  return (
    <section className="sticker-card p-4 space-y-3">
      <div className="flex items-center gap-2 border-b border-[var(--color-line)] pb-2">
        <Shield size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Privacy lock</h2>
      </div>
      <p className="text-xs text-[var(--color-ink-soft)]">
        Optional PIN for casual privacy. It is device-local and does not encrypt your data; include regular backups in your routine.
      </p>
      <div className="flex flex-wrap gap-2">
        {!hasPin ? (
          <button type="button" onClick={() => setEditing('set')} className="rounded-full bg-[var(--color-accent)] px-3 py-2 text-xs font-bold text-white">Set PIN</button>
        ) : (
          <>
            <button type="button" onClick={() => setEditing('change')} className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs font-bold">Change PIN</button>
            <button type="button" onClick={() => setEditing('off')} className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs font-bold">Turn off</button>
          </>
        )}
      </div>
      {hasPin && (
        <>
          <label className="flex items-center justify-between gap-3 text-xs">
            <span>Lock after app is hidden</span>
            <select
              aria-label="Lock timing"
              value={pinLockMinutes}
              onChange={async (event) => {
                const minutes = Number(event.target.value)
                await setPinLockMinutes(minutes)
              }}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1"
            >
              {[0, 1, 5, 15].map((minutes) => (
                <option key={minutes} value={minutes}>{minutes === 0 ? 'Immediately' : `${minutes} minute${minutes === 1 ? '' : 's'}`}</option>
              ))}
            </select>
          </label>
          <div className="space-y-2 border-t border-[var(--color-line)] pt-3">
            <h3 className="text-xs font-bold">Recovery question</h3>
            <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Your question" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs" />
            <input value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="One-word answer (4+ characters)" autoComplete="off" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs" />
            <button type="button" onClick={() => void saveRecovery()} className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs font-bold">Save recovery</button>
          </div>
        </>
      )}
      {editing && (
        <div className="space-y-2 border-t border-[var(--color-line)] pt-3">
          {hasPin && <input type="password" inputMode="numeric" maxLength={8} aria-label="Current PIN" value={currentPin} onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, ''))} placeholder="Current PIN" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-center tracking-widest" />}
          {editing !== 'off' && (
            <>
              <input type="password" inputMode="numeric" maxLength={8} aria-label="New PIN" value={newPin} onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))} placeholder="New 4–8 digit PIN" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-center tracking-widest" />
              <input type="password" inputMode="numeric" maxLength={8} aria-label="Confirm new PIN" value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, ''))} placeholder="Confirm PIN" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-center tracking-widest" />
            </>
          )}
          {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => void (editing === 'off' ? disablePin() : savePin())} className="rounded-full bg-[var(--color-accent)] px-3 py-2 text-xs font-bold text-white">Save</button>
            <button type="button" onClick={resetForm} className="rounded-full border border-[var(--color-line)] px-3 py-2 text-xs">Cancel</button>
          </div>
        </div>
      )}
    </section>
  )
}
