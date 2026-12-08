import { VoiceProviderError } from '../types'

export const DEEPGRAM_MODEL_ID = 'nova-3'
export const DEEPGRAM_WS_ENDPOINT =
  'wss://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true'
export const DEEPGRAM_DEFAULT_TIMEOUT_MS = 20_000

const CHUNK_SIZE_BYTES = 64 * 1024

export interface WebSocketLike {
  readyState: number
  binaryType: BinaryType
  onopen: ((ev: Event) => void) | null
  onmessage: ((ev: MessageEvent) => void) | null
  onerror: ((ev: Event) => void) | null
  onclose: ((ev: CloseEvent) => void) | null
  send: (data: string | ArrayBuffer | Blob | ArrayBufferView) => void
  close: (code?: number, reason?: string) => void
}

export interface DeepgramTranscribeOptions {
  apiKey: string
  timeoutMs?: number
  signal?: AbortSignal
  webSocketFactory?: (url: string, protocols?: string | string[]) => WebSocketLike
}

function defaultWebSocketFactory(url: string, protocols?: string | string[]): WebSocketLike {
  return new WebSocket(url, protocols)
}

interface DeepgramMessagePayload {
  type?: string
  is_final?: boolean
  err_code?: string
  err_msg?: string
  message?: string
  channel?: {
    alternatives?: Array<{ transcript?: string }>
  }
}

/**
 * Transcribes a recorded audio Blob through Deepgram Nova-3 over WebSocket
 * (`Sec-WebSocket-Protocol: ['token', apiKey]`), which works directly from browsers
 * and Capacitor Android WebView with zero backend proxy or CORS failures.
 */
export async function transcribeWithDeepgram(
  audioBlob: Blob,
  options: DeepgramTranscribeOptions
): Promise<string> {
  const apiKey = options.apiKey.trim()
  if (!apiKey) {
    throw new VoiceProviderError('missing_key', 'Deepgram API key is missing.')
  }

  if (options.signal?.aborted) {
    throw new VoiceProviderError('cancelled', 'Transcription cancelled.')
  }

  const wsFactory = options.webSocketFactory ?? defaultWebSocketFactory
  const timeoutMs = options.timeoutMs ?? DEEPGRAM_DEFAULT_TIMEOUT_MS
  const audioBuffer = await audioBlob.arrayBuffer()

  return new Promise<string>((resolve, reject) => {
    let settled = false
    let opened = false
    let closedByClient = false
    const finalChunks: string[] = []
    let latestInterim = ''

    const finishError = (err: VoiceProviderError) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }

    const finishSuccess = () => {
      if (settled) return
      settled = true
      cleanup()
      const combined = finalChunks.join(' ').trim() || latestInterim.trim()
      resolve(combined)
    }

    let ws: WebSocketLike
    try {
      ws = wsFactory(DEEPGRAM_WS_ENDPOINT, ['token', apiKey])
      ws.binaryType = 'arraybuffer'
    } catch (err: unknown) {
      reject(
        new VoiceProviderError(
          'network',
          err instanceof Error ? err.message : 'Unable to connect to Deepgram.'
        )
      )
      return
    }

    const timeoutId = globalThis.setTimeout(() => {
      try {
        ws.close(1000, 'timeout')
      } catch {
        // Ignore close failures
      }
      finishError(new VoiceProviderError('timeout', 'Deepgram request timed out.'))
    }, timeoutMs)

    const onAbort = () => {
      closedByClient = true
      try {
        ws.close(1000, 'aborted')
      } catch {
        // Ignore close failures
      }
      finishError(new VoiceProviderError('cancelled', 'Transcription cancelled.'))
    }

    const cleanup = () => {
      globalThis.clearTimeout(timeoutId)
      options.signal?.removeEventListener('abort', onAbort)
      ws.onopen = null
      ws.onmessage = null
      ws.onerror = null
      ws.onclose = null
    }

    options.signal?.addEventListener('abort', onAbort, { once: true })

    ws.onopen = () => {
      opened = true
      try {
        const bytes = new Uint8Array(audioBuffer)
        for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE_BYTES) {
          ws.send(bytes.slice(offset, Math.min(bytes.byteLength, offset + CHUNK_SIZE_BYTES)))
        }
        ws.send(JSON.stringify({ type: 'CloseStream' }))
      } catch (err: unknown) {
        finishError(
          new VoiceProviderError(
            'network',
            err instanceof Error ? err.message : 'Failed sending audio to Deepgram.'
          )
        )
      }
    }

    ws.onmessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return
      try {
        const payload = JSON.parse(event.data) as DeepgramMessagePayload
        if (payload.err_code || payload.type === 'Error') {
          const msg = payload.err_msg || payload.message || 'Deepgram returned an error.'
          const lower = msg.toLowerCase()
          const code =
            lower.includes('auth') || lower.includes('invalid') || lower.includes('token')
              ? 'invalid_key'
              : lower.includes('rate') || lower.includes('429')
                ? 'rate_limited'
                : 'server_error'
          finishError(new VoiceProviderError(code, msg))
          return
        }

        const transcript = payload.channel?.alternatives?.[0]?.transcript?.trim()
        if (transcript) {
          if (payload.is_final) {
            finalChunks.push(transcript)
            latestInterim = ''
          } else {
            latestInterim = transcript
          }
        }

        if (payload.type === 'Metadata') {
          closedByClient = true
          try {
            ws.close(1000, 'done')
          } catch {
            // Ignore close errors
          }
          finishSuccess()
        }
      } catch {
        // Ignore unparseable control frames
      }
    }

    ws.onerror = () => {
      if (!opened) {
        finishError(
          new VoiceProviderError(
            'invalid_key',
            'Deepgram rejected the connection. Check your Deepgram API key and network.'
          )
        )
      } else {
        finishError(new VoiceProviderError('network', 'Deepgram connection interrupted.'))
      }
    }

    ws.onclose = (ev: CloseEvent) => {
      if (settled) return
      if (closedByClient || finalChunks.length > 0 || latestInterim.length > 0) {
        finishSuccess()
        return
      }
      if (!opened) {
        finishError(
          new VoiceProviderError(
            'invalid_key',
            `Deepgram rejected connection (code ${ev?.code ?? 1006}). Verify your API key.`
          )
        )
        return
      }
      if (ev?.code === 1000 || ev?.code === 1001) {
        finishSuccess()
      } else {
        finishError(
          new VoiceProviderError(
            'network',
            `Deepgram closed unexpectedly (code ${ev?.code ?? 'unknown'}).`
          )
        )
      }
    }
  })
}

export async function testDeepgramApiKey(
  apiKey: string,
  options?: {
    webSocketFactory?: (url: string, protocols?: string | string[]) => WebSocketLike
    timeoutMs?: number
  }
): Promise<{ ok: boolean; message: string }> {
  const trimmed = apiKey.trim()
  if (!trimmed) {
    return { ok: false, message: 'Enter your Deepgram API key first.' }
  }

  const wsFactory = options?.webSocketFactory ?? defaultWebSocketFactory
  const timeoutMs = options?.timeoutMs ?? 10_000

  return new Promise((resolve) => {
    let settled = false
    let opened = false
    let ws: WebSocketLike

    const done = (ok: boolean, message: string) => {
      if (settled) return
      settled = true
      globalThis.clearTimeout(timer)
      try {
        ws.onopen = null
        ws.onerror = null
        ws.onclose = null
      } catch {
        // Ignore cleanup errors
      }
      resolve({ ok, message })
    }

    try {
      ws = wsFactory(DEEPGRAM_WS_ENDPOINT, ['token', trimmed])
    } catch (err: unknown) {
      resolve({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach Deepgram.',
      })
      return
    }

    const timer = globalThis.setTimeout(() => {
      try {
        ws.close(1000, 'test-timeout')
      } catch {
        // Ignore close failures
      }
      done(false, 'Timed out waiting for Deepgram.')
    }, timeoutMs)

    ws.onopen = () => {
      opened = true
      try {
        ws.send(JSON.stringify({ type: 'CloseStream' }))
        ws.close(1000, 'test-ok')
      } catch {
        // Ignore close failures
      }
      done(true, 'Deepgram Nova-3 API key verified.')
    }

    ws.onerror = () => {
      if (!opened) {
        done(false, 'Deepgram rejected the API key or could not be reached.')
      }
    }

    ws.onclose = () => {
      if (!opened) {
        done(false, 'Deepgram rejected the API key.')
      }
    }
  })
}
