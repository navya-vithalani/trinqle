import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { isNativeAndroid } from '../../native/platform'
import { VoiceProviderError } from '../types'

export interface DeviceSpeechPluginInterface {
  isAvailable: () => Promise<{ available: boolean; onDevice: boolean }>
  startListening: (options?: {
    preferOffline?: boolean
    language?: string
  }) => Promise<{ text: string }>
  stopListening: () => Promise<void>
  cancelListening: () => Promise<void>
  addListener?: (
    eventName: 'deviceSpeechPartial' | 'deviceSpeechState',
    listenerFunc: (data: { text?: string; status?: string }) => void
  ) => Promise<PluginListenerHandle>
}

const DeviceSpeechPlugin = registerPlugin<DeviceSpeechPluginInterface>('DeviceSpeech')

interface SpeechRecognitionAlternativeLike {
  transcript?: string
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean
  0?: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex?: number
  results?: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error?: string
  message?: string
}

interface BrowserSpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

function getBrowserSpeechRecognitionCtor(): (new () => BrowserSpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognitionLike
    webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export async function isDeviceSpeechAvailable(
  forceNative?: boolean
): Promise<{ available: boolean; mode: 'android' | 'web' | 'unsupported'; onDevice?: boolean }> {
  const useAndroid = forceNative ?? isNativeAndroid()
  if (useAndroid) {
    try {
      const res = await DeviceSpeechPlugin.isAvailable()
      return {
        available: Boolean(res?.available),
        mode: res?.available ? 'android' : 'unsupported',
        onDevice: Boolean(res?.onDevice),
      }
    } catch {
      return { available: false, mode: 'unsupported' }
    }
  }
  const ctor = getBrowserSpeechRecognitionCtor()
  return {
    available: ctor !== null,
    mode: ctor !== null ? 'web' : 'unsupported',
  }
}

export interface DeviceSpeechSession {
  stop: () => Promise<string>
  cancel: () => void
  promise: Promise<string>
}

export interface StartDeviceSpeechOptions {
  preferOffline?: boolean
  language?: string
  onPartial?: (partialText: string) => void
  pluginOverride?: DeviceSpeechPluginInterface
  forceNative?: boolean
}

export function startDeviceSpeechListening(
  options: StartDeviceSpeechOptions = {}
): DeviceSpeechSession {
  const useAndroid = options.forceNative ?? isNativeAndroid()
  const plugin = options.pluginOverride ?? DeviceSpeechPlugin

  if (useAndroid) {
    let listenerHandle: PluginListenerHandle | null = null
    let cancelled = false

    const listenPromise = (async () => {
      if (options.onPartial && typeof plugin.addListener === 'function') {
        listenerHandle = await plugin
          .addListener('deviceSpeechPartial', (evt) => {
            if (evt.text) options.onPartial?.(evt.text)
          })
          .catch(() => null)
      }
      try {
        const res = await plugin.startListening({
          preferOffline: options.preferOffline ?? true,
          language: options.language,
        })
        if (cancelled) {
          throw new VoiceProviderError('cancelled', 'Transcription cancelled.')
        }
        return (res?.text ?? '').trim()
      } catch (err: unknown) {
        if (err instanceof VoiceProviderError) throw err
        const rawCode =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : ''
        const mappedCode =
          rawCode === 'permission_denied' ||
          rawCode === 'network' ||
          rawCode === 'language_unavailable' ||
          rawCode === 'cancelled' ||
          rawCode === 'unsupported'
            ? rawCode
            : rawCode === 'busy'
              ? 'busy'
              : 'unknown'
        const msg = err instanceof Error ? err.message : 'Device speech failed.'
        throw new VoiceProviderError(mappedCode, msg)
      } finally {
        void listenerHandle?.remove?.()
      }
    })()

    return {
      promise: listenPromise,
      stop: async () => {
        await plugin.stopListening().catch(() => {})
        return listenPromise
      },
      cancel: () => {
        cancelled = true
        void plugin.cancelListening().catch(() => {})
        void listenerHandle?.remove?.()
      },
    }
  }

  const Ctor = getBrowserSpeechRecognitionCtor()
  if (!Ctor) {
    const failed = Promise.reject(
      new VoiceProviderError(
        'unsupported',
        'Device speech is unavailable in this browser. It works best in the Android app.'
      )
    )
    return {
      promise: failed,
      stop: () => failed,
      cancel: () => {},
    }
  }

  const recognition = new Ctor()
  recognition.continuous = true
  recognition.interimResults = true
  recognition.lang = options.language || (typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US')

  let settled = false
  let cancelled = false
  let finalizedText = ''
  let latestInterim = ''

  let resolveRun!: (text: string) => void
  let rejectRun!: (err: VoiceProviderError) => void
  const promise = new Promise<string>((resolve, reject) => {
    resolveRun = resolve
    rejectRun = reject
  })

  recognition.onresult = (event: SpeechRecognitionEventLike) => {
    if (!event.results) return
    let nextFinal = ''
    let nextInterim = ''
    for (let i = 0; i < event.results.length; i += 1) {
      const item = event.results[i]
      const transcript = item?.[0]?.transcript ?? ''
      if (item?.isFinal) {
        nextFinal += `${transcript} `
      } else {
        nextInterim += transcript
      }
    }
    finalizedText = nextFinal.trim()
    latestInterim = nextInterim.trim()
    const combined = [finalizedText, latestInterim].filter(Boolean).join(' ').trim()
    if (combined) options.onPartial?.(combined)
  }

  recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
    if (settled) return
    const code = event?.error || 'unknown'
    if (code === 'no-speech') {
      settled = true
      resolveRun('')
      return
    }
    if (code === 'aborted' || cancelled) {
      settled = true
      rejectRun(new VoiceProviderError('cancelled', 'Speech dictation cancelled.'))
      return
    }
    const friendly =
      code === 'not-allowed' || code === 'service-not-allowed'
        ? 'Microphone permission was denied for speech dictation.'
        : code === 'network'
          ? 'This browser speech service needs network access; Android supports offline device speech.'
          : event?.message || `Device speech error (${code}).`
    settled = true
    rejectRun(new VoiceProviderError(code === 'network' ? 'network' : 'unknown', friendly))
  }

  recognition.onend = () => {
    if (settled) return
    settled = true
    if (cancelled) {
      rejectRun(new VoiceProviderError('cancelled', 'Speech dictation cancelled.'))
      return
    }
    const text = [finalizedText, latestInterim].filter(Boolean).join(' ').trim()
    resolveRun(text)
  }

  try {
    recognition.start()
  } catch (err: unknown) {
    if (!settled) {
      settled = true
      rejectRun(
        new VoiceProviderError(
          'unknown',
          err instanceof Error ? err.message : 'Unable to start device speech.'
        )
      )
    }
  }

  return {
    promise,
    stop: async () => {
      try {
        recognition.stop()
      } catch {
        // Ignore stop when already ended
      }
      return promise
    },
    cancel: () => {
      cancelled = true
      try {
        recognition.abort()
      } catch {
        // Ignore abort errors
      }
    },
  }
}
