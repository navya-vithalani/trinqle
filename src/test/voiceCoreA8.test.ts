import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import { loadAppSettings, saveAppSetting } from '../core/settings'
import { exportFullBackupZip, importFullBackupZip } from '../core/fullBackup'
import {
  insertTranscriptIntoText,
  isDeviceSpeechAvailable,
  startDeviceSpeechListening,
  VoiceProviderError,
  type DeviceSpeechPluginInterface,
} from '../core/voice'

describe('v2.2 Section A: Android Device Speech, Text Insertion & Voice Settings', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB(`test_voice_${Date.now()}_${Math.random()}`)
    await db.open()
  })

  it('inserts transcripts at cursor for multiline and appends with space for single-line', () => {
    const mid = insertTranscriptIntoText({
      currentValue: 'Morning walk felt calm.',
      transcript: 'really',
      multiline: true,
      selectionStart: 13,
      selectionEnd: 13,
    })
    expect(mid.nextValue).toBe('Morning walk really felt calm.')

    const replaceSel = insertTranscriptIntoText({
      currentValue: 'Today was bad overall.',
      transcript: 'peaceful',
      multiline: true,
      selectionStart: 10,
      selectionEnd: 13,
    })
    expect(replaceSel.nextValue).toBe('Today was peaceful overall.')

    const single = insertTranscriptIntoText({
      currentValue: 'Sunny morning',
      transcript: 'with coffee',
      multiline: false,
    })
    expect(single.nextValue).toBe('Sunny morning with coffee')

    const capped = insertTranscriptIntoText({
      currentValue: 'Hello',
      transcript: 'world',
      multiline: false,
      maxLength: 8,
    })
    expect(capped.nextValue).toBe('Hello wo')
  })

  it('streams Android DeviceSpeech plugin partials, stop(), and cancel()', async () => {
    let partialCallback: ((data: { text?: string }) => void) | undefined
    let resolveListening!: (res: { text: string }) => void
    let rejectListening!: (err: Error) => void

    const pluginMock: DeviceSpeechPluginInterface = {
      isAvailable: vi.fn(async () => ({ available: true, onDevice: true })),
      startListening: vi.fn(
        () =>
          new Promise<{ text: string }>((resolve, reject) => {
            resolveListening = resolve
            rejectListening = reject
          })
      ),
      stopListening: vi.fn(async () => {
        resolveListening({ text: 'quiet walk after rain' })
      }),
      cancelListening: vi.fn(async () => {
        rejectListening(new Error('Cancelled'))
      }),
      addListener: vi.fn(async (_event, cb) => {
        partialCallback = cb
        return { remove: vi.fn(async () => {}) }
      }),
    }

    const onPartial = vi.fn()
    const session = startDeviceSpeechListening({
      preferOffline: true,
      onPartial,
      pluginOverride: pluginMock,
      forceNative: true,
    })

    await new Promise((r) => setTimeout(r, 0))
    partialCallback?.({ text: 'quiet walk' })
    expect(onPartial).toHaveBeenCalledWith('quiet walk')

    const finalText = await session.stop()
    expect(pluginMock.stopListening).toHaveBeenCalledTimes(1)
    expect(finalText).toBe('quiet walk after rain')

    const cancelSession = startDeviceSpeechListening({
      pluginOverride: pluginMock,
      forceNative: true,
    })
    cancelSession.cancel()
    await expect(cancelSession.promise).rejects.toBeInstanceOf(VoiceProviderError)

    const webAvail = await isDeviceSpeechAvailable(false)
    expect(['web', 'unsupported']).toContain(webAvail.mode)
  })

  it('persists voiceMode cleanly and migrates legacy offline/online_first values to on', async () => {
    await saveAppSetting('voiceMode', 'on', db)
    expect((await loadAppSettings(db)).voiceMode).toBe('on')

    await db.settings.put({ key: 'voiceMode', value: 'offline' })
    expect((await loadAppSettings(db)).voiceMode).toBe('on')

    await db.settings.put({ key: 'voiceMode', value: 'online_first' })
    expect((await loadAppSettings(db)).voiceMode).toBe('on')

    const { blob } = await exportFullBackupZip(db)
    const restoredDb = new TrinqleDB(`test_voice_restore_${Date.now()}_${Math.random()}`)
    await restoredDb.open()
    await importFullBackupZip(new Uint8Array(await blob.arrayBuffer()), restoredDb, {
      mode: 'replace',
    })
    expect((await loadAppSettings(restoredDb)).voiceMode).toBe('on')
  })
})
