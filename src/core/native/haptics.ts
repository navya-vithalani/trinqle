import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { isNativePlatform } from './platform'

export type HapticFeedbackKind = 'tick' | 'medium' | 'success'

let lastHapticAtMs = 0

/**
 * Triggers tactile feedback via Capacitor Haptics on native Android/iOS,
 * falling back to navigator.vibrate on supported web browsers.
 */
export function triggerNativeOrWebHaptic(
  enabled: boolean,
  durationMs = 15,
  kind: HapticFeedbackKind = 'tick',
  minIntervalMs = 0
): void {
  if (!enabled) return
  if (minIntervalMs > 0) {
    const now = Date.now()
    if (now - lastHapticAtMs < minIntervalMs) return
    lastHapticAtMs = now
  }

  if (isNativePlatform()) {
    if (kind === 'success') {
      void Haptics.notification({ type: NotificationType.Success }).catch(() => {})
    } else if (kind === 'medium') {
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {})
    } else {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
    }
    return
  }

  if (typeof navigator === 'undefined') return
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs)
    }
  } catch {
    // Ignore vibration errors in restricted browsers
  }
}
