import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  createSecretCredential,
  getThrottleDelayMs,
  normalizeRecoveryAnswer,
  verifySecretCredential,
} from '../core/pinLock'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { PinLockScreen } from '../ui/security/PinLockScreen'

describe('device-local PIN credentials', () => {
  it('hashes credentials with independent salts and verifies only the matching secret', async () => {
    const first = await createSecretCredential('4821')
    const second = await createSecretCredential('4821')

    expect(first.salt).not.toBe(second.salt)
    expect(first.hash).not.toBe(second.hash)
    await expect(verifySecretCredential('4821', first.hash, first.salt)).resolves.toBe(true)
    await expect(verifySecretCredential('4822', first.hash, first.salt)).resolves.toBe(false)
  })

  it('normalizes recovery answers and applies increasing persisted-throttle delays', () => {
    expect(normalizeRecoveryAnswer('  Caf\u00e9  ')).toBe('cafe')
    expect(getThrottleDelayMs(4)).toBe(0)
    expect(getThrottleDelayMs(5)).toBe(30_000)
    expect(getThrottleDelayMs(6)).toBe(60_000)
    expect(getThrottleDelayMs(100)).toBe(24 * 60 * 60 * 1000)
  })

  it('renders a themed numeric keypad on the lock screen with recovery entry when configured', () => {
    const html = renderToStaticMarkup(
      createElement(PinLockScreen, {
        settings: {
          ...DEFAULT_APP_SETTINGS,
          pinHash: 'abc',
          pinSalt: 'def',
          pinRecoveryQuestion: 'Favorite tea?',
          pinRecoveryHash: 'ghi',
          pinRecoverySalt: 'jkl',
        },
        onUnlock: () => {},
      })
    )
    expect(html).toContain('role="group" aria-label="PIN keypad"')
    expect(html).toContain('aria-label="Digit 1"')
    expect(html).toContain('aria-label="Digit 0"')
    expect(html).toContain('Forgot PIN?')
  })
})
