import { Capacitor } from '@capacitor/core'

declare global {
  interface Window {
    TrinqleAndroidPrint?: {
      printPage?: (jobName?: string) => void
    }
  }
}

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

/**
 * Triggers Android's native PrintManager when inside the Capacitor shell so
 * Save-as-PDF works cleanly in BookPrintModal, falling back to window.print() on web.
 */
export function triggerPrintDocument(jobName = 'Trinqle Storybook'): void {
  if (typeof window === 'undefined') return
  const androidPrint = window.TrinqleAndroidPrint?.printPage
  if (isNativeAndroid() && typeof androidPrint === 'function') {
    androidPrint(jobName)
    return
  }
  window.print()
}
