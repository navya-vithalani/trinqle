import { describe, it, expect, beforeEach, vi } from 'vitest'

const deleteChannelMock = vi.fn(async () => {})
const createChannelMock = vi.fn(async () => {})
const impactMock = vi.fn(async () => {})
const notificationMock = vi.fn(async () => {})
let nativePlatform = true
let nativeAndroid = true

vi.mock('../core/native/platform', () => ({
  isNativePlatform: () => nativePlatform,
  isNativeAndroid: () => nativeAndroid,
  triggerPrintDocument: vi.fn(),
}))

vi.mock('@capacitor/local-notifications', () => ({
  Weekday: {
    Sunday: 1,
    Monday: 2,
    Tuesday: 3,
    Wednesday: 4,
    Thursday: 5,
    Friday: 6,
    Saturday: 7,
  },
  LocalNotifications: {
    deleteChannel: deleteChannelMock,
    createChannel: createChannelMock,
    checkPermissions: vi.fn(async () => ({ display: 'granted' })),
    requestPermissions: vi.fn(async () => ({ display: 'granted' })),
    cancel: vi.fn(async () => {}),
    schedule: vi.fn(async () => ({ notifications: [] })),
  },
}))

vi.mock('@capacitor/haptics', () => ({
  ImpactStyle: {
    Light: 'LIGHT',
    Medium: 'MEDIUM',
    Heavy: 'HEAVY',
  },
  NotificationType: {
    Success: 'SUCCESS',
    Warning: 'WARNING',
    Error: 'ERROR',
  },
  Haptics: {
    impact: impactMock,
    notification: notificationMock,
  },
}))

describe('Native Android Heads-Up Notification Channel & Haptics', () => {
  beforeEach(() => {
    nativePlatform = true
    nativeAndroid = true
    deleteChannelMock.mockClear()
    createChannelMock.mockClear()
    impactMock.mockClear()
    notificationMock.mockClear()
  })

  it('migrates legacy channel and creates IMPORTANCE_HIGH heads-up channel', async () => {
    const {
      ensureNativeNotificationChannel,
      LEGACY_TRINQLE_REMINDERS_CHANNEL_ID,
      TRINQLE_REMINDERS_CHANNEL_ID,
    } = await import('../core/native/notifications')

    await ensureNativeNotificationChannel()

    expect(deleteChannelMock).toHaveBeenCalledWith({
      id: LEGACY_TRINQLE_REMINDERS_CHANNEL_ID,
    })
    expect(createChannelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: TRINQLE_REMINDERS_CHANNEL_ID,
        importance: 4,
        vibration: true,
      })
    )
  }, 15_000)

  it('uses Capacitor Haptics on native and navigator.vibrate on web', async () => {
    const { triggerNativeOrWebHaptic } = await import('../core/native/haptics')

    const vibrateSpy = vi.fn()
    Object.defineProperty(globalThis, 'navigator', {
      value: { vibrate: vibrateSpy },
      configurable: true,
    })

    // Disabled does nothing
    triggerNativeOrWebHaptic(false)
    expect(impactMock).not.toHaveBeenCalled()
    expect(vibrateSpy).not.toHaveBeenCalled()

    // Native tick uses ImpactStyle.Light, success uses NotificationType.Success
    triggerNativeOrWebHaptic(true, 12, 'tick')
    expect(impactMock).toHaveBeenCalledWith({ style: 'LIGHT' })

    triggerNativeOrWebHaptic(true, 18, 'success')
    expect(notificationMock).toHaveBeenCalledWith({ type: 'SUCCESS' })
    expect(vibrateSpy).not.toHaveBeenCalled()

    // Web fallback uses navigator.vibrate
    nativePlatform = false
    nativeAndroid = false
    triggerNativeOrWebHaptic(true, 14, 'tick')
    expect(vibrateSpy).toHaveBeenCalledWith(14)
  })
})
