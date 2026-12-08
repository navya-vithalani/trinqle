import { VoiceProviderError } from '../types'

export const GROQ_TRANSCRIPTION_ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions'
export const GROQ_MODELS_ENDPOINT = 'https://api.groq.com/openai/v1/models'
export const GROQ_MODEL_ID = 'whisper-large-v3-turbo'
export const GROQ_TIMEOUT_MS = 20_000

function extensionForAudioMime(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a'
  if (lower.includes('ogg')) return 'ogg'
  if (lower.includes('wav')) return 'wav'
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3'
  return 'webm'
}

export interface GroqTranscribeOptions {
  apiKey: string
  signal?: AbortSignal
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export async function transcribeWithGroq(
  audioBlob: Blob,
  options: GroqTranscribeOptions
): Promise<string> {
  const key = options.apiKey.trim()
  if (!key) {
    throw new VoiceProviderError('missing_key', 'No Groq API key is saved.')
  }

  const fetchFn = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? GROQ_TIMEOUT_MS
  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const onExternalAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onExternalAbort, { once: true })

  try {
    const ext = extensionForAudioMime(audioBlob.type || 'audio/webm')
    const formData = new FormData()
    formData.append('file', audioBlob, `recording.${ext}`)
    formData.append('model', GROQ_MODEL_ID)
    formData.append('language', 'en')
    formData.append('response_format', 'json')

    const res = await fetchFn(GROQ_TRANSCRIPTION_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      body: formData,
      signal: controller.signal,
    })

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new VoiceProviderError('invalid_key', 'Groq API key was rejected.', res.status)
      }
      if (res.status === 429) {
        throw new VoiceProviderError('rate_limited', 'Groq rate limit reached.', res.status)
      }
      throw new VoiceProviderError(
        'server_error',
        `Groq transcription failed (${res.status}).`,
        res.status
      )
    }

    const payload = (await res.json()) as { text?: unknown }
    if (!payload || typeof payload.text !== 'string') {
      throw new VoiceProviderError('server_error', 'Unexpected response from Groq.')
    }
    return payload.text.trim()
  } catch (err: unknown) {
    if (err instanceof VoiceProviderError) {
      throw err
    }
    if (timedOut) {
      throw new VoiceProviderError('timeout', 'Groq transcription timed out.')
    }
    if (options.signal?.aborted) {
      throw new VoiceProviderError('cancelled', 'Transcription cancelled.')
    }
    throw new VoiceProviderError('network', 'Unable to reach Groq.')
  } finally {
    globalThis.clearTimeout(timeoutId)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }
}

export async function testGroqApiKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; message: string }> {
  const key = apiKey.trim()
  if (!key) {
    return { ok: false, message: 'Enter a Groq API key first.' }
  }

  const controller = new AbortController()
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 10_000)

  try {
    const res = await fetchImpl(GROQ_MODELS_ENDPOINT, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      signal: controller.signal,
    })
    if (res.ok) {
      return { ok: true, message: 'Key verified with Groq.' }
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Key was rejected by Groq (401).' }
    }
    if (res.status === 429) {
      return { ok: false, message: 'Groq rate limit reached (429). Try again shortly.' }
    }
    return { ok: false, message: `Groq returned HTTP ${res.status}.` }
  } catch {
    return { ok: false, message: 'Network error while checking Groq key.' }
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}
