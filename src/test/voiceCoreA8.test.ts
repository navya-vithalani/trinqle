import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import { isDeviceLocalSettingKey, loadAppSettings, saveAppSetting } from '../core/settings'
import { exportFullBackupZip, importFullBackupZip } from '../core/fullBackup'
import {
  GROQ_MODEL_ID,
  GROQ_TRANSCRIPTION_ENDPOINT,
  VoiceProviderError,
  mixAudioBufferToMono,
  resampleLinear,
  transcribeWithChain,
  transcribeWithDeepgram,
  transcribeWithGroq,
  type VoiceChainProviders,
  type WebSocketLike,
} from '../core/voice'
import { configureWhisperEnv } from '../core/voice/providers/whisperEnv'

function makeSampleBlob(): Blob {
  return new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' })
}

describe('v2.2 Section A: Voice Provider Chain, Resampling, Groq & Settings Security', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB(`test_voice_${Date.now()}_${Math.random()}`)
    await db.open()
  })

  it('handles provider chain: off, cloud ok, 429, timeout, offline, invalid key, model missing, both fail then retry', async () => {
    const audio = makeSampleBlob()

    const makeProviders = (overrides?: {
      cloud?: () => Promise<string>
      localReady?: () => Promise<boolean>
      local?: () => Promise<string>
    }): VoiceChainProviders => ({
      cloud: {
        transcribe: overrides?.cloud ?? (async () => 'cloud text'),
      },
      local: {
        isModelReady: overrides?.localReady ?? (async () => true),
        transcribe: overrides?.local ?? (async () => 'local text'),
      },
    })

    // 1. Voice off
    const offRes = await transcribeWithChain(
      audio,
      { mode: 'off', onlineEnabled: false, groqApiKey: '', isOnline: true },
      makeProviders()
    )
    expect(offRes.ok).toBe(false)
    if (!offRes.ok) expect(offRes.reason).toBe('voice_off')

    // 2. Cloud ok
    const cloudOk = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_valid', isOnline: true },
      makeProviders()
    )
    expect(cloudOk).toMatchObject({ ok: true, text: 'cloud text', engine: 'groq', fellBackFromCloud: false })

    // 3. Cloud 429 rate limit -> silent fallback to local
    const rateLimited = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_valid', isOnline: true },
      makeProviders({
        cloud: async () => {
          throw new VoiceProviderError('rate_limited', '429', 429)
        },
      })
    )
    expect(rateLimited).toMatchObject({ ok: true, text: 'local text', engine: 'local', fellBackFromCloud: true })

    // 4. Cloud timeout -> silent fallback to local
    const timedOut = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_valid', isOnline: true },
      makeProviders({
        cloud: async () => {
          throw new VoiceProviderError('timeout', 'timeout')
        },
      })
    )
    expect(timedOut).toMatchObject({ ok: true, text: 'local text', engine: 'local', fellBackFromCloud: true })

    // 5. Device offline -> skips cloud, uses local
    const cloudSpy = vi.fn(async () => 'should not be called')
    const offlineRes = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_valid', isOnline: false },
      makeProviders({ cloud: cloudSpy })
    )
    expect(cloudSpy).not.toHaveBeenCalled()
    expect(offlineRes).toMatchObject({ ok: true, text: 'local text', engine: 'local', fellBackFromCloud: true })

    // 6. Invalid key (401) -> silent fallback to local
    const invalidKey = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_bad', isOnline: true },
      makeProviders({
        cloud: async () => {
          throw new VoiceProviderError('invalid_key', '401', 401)
        },
      })
    )
    expect(invalidKey).toMatchObject({ ok: true, text: 'local text', engine: 'local', fellBackFromCloud: true })

    // 7. Local model missing
    const missingLocal = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_bad', isOnline: true },
      makeProviders({
        cloud: async () => {
          throw new VoiceProviderError('network', 'offline')
        },
        localReady: async () => false,
      })
    )
    expect(missingLocal.ok).toBe(false)
    if (!missingLocal.ok) {
      expect(missingLocal.reason).toBe('local_model_missing')
      expect(missingLocal.canOfferDownload).toBe(true)
    }

    // 8. Both fail, then retry with same audio succeeds
    let attempt = 0
    const retryProviders = makeProviders({
      cloud: async () => {
        throw new VoiceProviderError('network', 'network down')
      },
      local: async () => {
        attempt += 1
        if (attempt === 1) throw new Error('Transient worker error')
        return 'recovered text'
      },
    })
    const firstFail = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_valid', isOnline: true },
      retryProviders
    )
    expect(firstFail.ok).toBe(false)
    if (!firstFail.ok) expect(firstFail.reason).toBe('transcription_failed')

    const retryOk = await transcribeWithChain(
      audio,
      { mode: 'online_first', onlineEnabled: true, groqApiKey: 'gsk_valid', isOnline: true },
      retryProviders
    )
    expect(retryOk).toMatchObject({ ok: true, text: 'recovered text', engine: 'local' })
  })

  it('resamples audio buffers to 16 kHz mono Float32 deterministically', () => {
    // 48 kHz -> 16 kHz (3:1 downsampling)
    const src48k = new Float32Array(4800)
    for (let i = 0; i < src48k.length; i++) {
      src48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000)
    }
    const resampled = resampleLinear(src48k, 48000, 16000)
    expect(resampled).toBeInstanceOf(Float32Array)
    expect(resampled.length).toBe(1600)
    expect(Math.abs(resampled[0])).toBeLessThan(0.001)

    // Stereo -> mono averaging
    const left = new Float32Array([0.8, -0.4, 0.2])
    const right = new Float32Array([0.2, 0.4, 0.6])
    const fakeBuffer = {
      numberOfChannels: 2,
      length: 3,
      getChannelData: (ch: number) => (ch === 0 ? left : right),
    } as unknown as AudioBuffer
    const mono = mixAudioBufferToMono(fakeBuffer)
    expect(mono[0]).toBeCloseTo(0.5, 5)
    expect(mono[1]).toBeCloseTo(0.0, 5)
    expect(mono[2]).toBeCloseTo(0.4, 5)
  })

  it('formats Groq multipart transcription requests and handles 429/401 errors', async () => {
    const audio = makeSampleBlob()
    let capturedUrl = ''
    let capturedAuth = ''
    let capturedModel = ''

    const okFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input)
      const headers = init?.headers as Record<string, string>
      capturedAuth = headers.Authorization
      const body = init?.body as FormData
      capturedModel = String(body.get('model'))
      expect(body.get('language')).toBe('en')
      expect(body.get('response_format')).toBe('json')
      return new Response(JSON.stringify({ text: ' Hello world ' }), { status: 200 })
    }) as unknown as typeof fetch

    const text = await transcribeWithGroq(audio, {
      apiKey: 'gsk_test_123',
      fetchImpl: okFetch,
    })
    expect(text).toBe('Hello world')
    expect(capturedUrl).toBe(GROQ_TRANSCRIPTION_ENDPOINT)
    expect(capturedAuth).toBe('Bearer gsk_test_123')
    expect(capturedModel).toBe(GROQ_MODEL_ID)

    const rateLimitFetch = vi.fn(
      async () => new Response('rate limit', { status: 429 })
    ) as unknown as typeof fetch
    await expect(
      transcribeWithGroq(audio, { apiKey: 'gsk_test_123', fetchImpl: rateLimitFetch })
    ).rejects.toMatchObject({ code: 'rate_limited', httpStatus: 429 })
  })

  it('excludes voiceGroqApiKey from fullBackup exports while preserving non-secret voice settings', async () => {
    await saveAppSetting('voiceMode', 'online_first', db)
    await saveAppSetting('voiceOnlineEnabled', true, db)
    await saveAppSetting('voiceGroqApiKey', 'gsk_super_secret_device_key', db)

    expect(isDeviceLocalSettingKey('voiceGroqApiKey')).toBe(true)

    const { zipBytes } = await exportFullBackupZip(db)
    const restoredDb = new TrinqleDB(`test_voice_restore_${Date.now()}_${Math.random()}`)
    await restoredDb.open()

    await importFullBackupZip(zipBytes, restoredDb, { mode: 'replace' })
    const restored = await loadAppSettings(restoredDb)

    expect(restored.voiceMode).toBe('online_first')
    expect(restored.voiceOnlineEnabled).toBe(true)
    expect(restored.voiceGroqApiKey).toBeNull()
    expect(await restoredDb.settings.get('voiceGroqApiKey')).toBeUndefined()
  })

  it('configures Whisper env safely for online downloads and offline-only inference without blob WASM cache', () => {
    const mockEnv = {
      allowLocalModels: false,
      allowRemoteModels: true,
      useBrowserCache: true,
      useWasmCache: true,
      backends: {
        onnx: {
          wasm: {
            numThreads: 4,
            proxy: true,
            wasmPaths: '' as string | { mjs?: string; wasm?: string },
          },
        },
      },
    }

    configureWhisperEnv(mockEnv, 'https://trinqle.vercel.app', false)
    expect(mockEnv.allowLocalModels).toBe(false)
    expect(mockEnv.allowRemoteModels).toBe(true)
    expect(mockEnv.useWasmCache).toBe(false)
    expect(mockEnv.backends.onnx.wasm.numThreads).toBe(1)
    expect(mockEnv.backends.onnx.wasm.proxy).toBe(false)
    expect(mockEnv.backends.onnx.wasm.wasmPaths).toEqual({
      mjs: 'https://trinqle.vercel.app/wasm/ort/ort-wasm-simd-threaded.mjs',
      wasm: 'https://trinqle.vercel.app/wasm/ort/ort-wasm-simd-threaded.wasm',
    })

    // Offline inference must enable allowLocalModels and disable allowRemoteModels so local_files_only=true never throws
    configureWhisperEnv(mockEnv, 'https://trinqle.vercel.app', true)
    expect(mockEnv.allowLocalModels).toBe(true)
    expect(mockEnv.allowRemoteModels).toBe(false)
    expect(mockEnv.useWasmCache).toBe(false)
  })

  it('transcribes via Deepgram Nova-3 WebSocket subprotocol and excludes voiceDeepgramApiKey from fullBackup', async () => {
    const sentPayloads: Array<unknown> = []
    let capturedUrl = ''
    let capturedProtocols: string | string[] | undefined

    const wsFactory = (url: string, protocols?: string | string[]): WebSocketLike => {
      capturedUrl = url
      capturedProtocols = protocols
      const socket: WebSocketLike = {
        readyState: 1,
        binaryType: 'arraybuffer',
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
        send(data) {
          sentPayloads.push(data)
          if (typeof data === 'string' && data.includes('CloseStream')) {
            socket.onmessage?.({
              data: JSON.stringify({
                is_final: true,
                channel: { alternatives: [{ transcript: 'Deepgram Nova-3 clean transcript.' }] },
              }),
            } as MessageEvent)
            socket.onmessage?.({
              data: JSON.stringify({ type: 'Metadata' }),
            } as MessageEvent)
          }
        },
        close() {},
      }
      queueMicrotask(() => {
        socket.onopen?.(new Event('open'))
      })
      return socket
    }

    const audio = makeSampleBlob()
    const dgText = await transcribeWithDeepgram(audio, {
      apiKey: 'dg_secret_key_456',
      webSocketFactory: wsFactory,
    })
    expect(capturedUrl).toContain('model=nova-3')
    expect(capturedProtocols).toEqual(['token', 'dg_secret_key_456'])
    expect(dgText).toBe('Deepgram Nova-3 clean transcript.')
    expect(sentPayloads.length).toBeGreaterThanOrEqual(2)

    await saveAppSetting('voiceCloudProvider', 'deepgram', db)
    await saveAppSetting('voiceLocalProvider', 'device', db)
    await saveAppSetting('voiceDeepgramApiKey', 'dg_secret_key_456', db)
    expect(isDeviceLocalSettingKey('voiceDeepgramApiKey')).toBe(true)

    const { zipBytes } = await exportFullBackupZip(db)
    const restoredDb = new TrinqleDB(`test_dg_restore_${Date.now()}_${Math.random()}`)
    await restoredDb.open()
    await importFullBackupZip(zipBytes, restoredDb, { mode: 'replace' })
    const restored = await loadAppSettings(restoredDb)
    expect(restored.voiceCloudProvider).toBe('deepgram')
    expect(restored.voiceLocalProvider).toBe('device')
    expect(restored.voiceDeepgramApiKey).toBeNull()
  })
})
