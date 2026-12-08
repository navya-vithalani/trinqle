import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
  type ProgressInfo,
} from '@huggingface/transformers'
import { configureWhisperEnv, WHISPER_MODEL_ID } from './whisperEnv'

export { WHISPER_MODEL_ID }

const workerOrigin = typeof self !== 'undefined' && self.location ? self.location.origin : ''
configureWhisperEnv(env, workerOrigin, false)

let activeFetchController: AbortController | null = null
let activeLocalOnly = false
const nativeFetch = globalThis.fetch.bind(globalThis)
env.fetch = (input: string | URL, init?: RequestInit) => {
  const urlStr = typeof input === 'string' ? input : input.toString()
  // During offline-only loads, cache misses for optional model files (e.g. chat_template.jinja)
  // fall through to /models/...; short-circuit with 404 so SPA fallback HTML is never fetched.
  if (activeLocalOnly && (urlStr.includes('/models/') || !urlStr.startsWith('http'))) {
    return Promise.resolve(new Response(null, { status: 404, statusText: 'Not Found' }))
  }
  if (!activeFetchController) {
    return nativeFetch(input, init)
  }
  const signal = init?.signal
    ? AbortSignal.any([init.signal, activeFetchController.signal])
    : activeFetchController.signal
  return nativeFetch(input, { ...init, signal })
}

let recognizerPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null

const fileProgressMap = new Map<string, { loaded: number; total: number }>()

function reportProgress(requestId: string, info: ProgressInfo): void {
  if (info.status === 'progress' && info.file) {
    fileProgressMap.set(info.file, {
      loaded: info.loaded ?? 0,
      total: info.total ?? 0,
    })
  } else if (info.status === 'done' && info.file) {
    const existing = fileProgressMap.get(info.file)
    if (existing) {
      fileProgressMap.set(info.file, {
        loaded: existing.total,
        total: existing.total,
      })
    }
  }

  let loadedBytes = 0
  let totalBytes = 0
  for (const entry of fileProgressMap.values()) {
    loadedBytes += entry.loaded
    totalBytes += entry.total
  }

  const progressPct =
    totalBytes > 0
      ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
      : info.status === 'progress' && typeof info.progress === 'number'
        ? Math.min(100, Math.round(info.progress))
        : 0

  self.postMessage({
    type: 'progress',
    requestId,
    progressPct,
    loadedBytes,
    totalBytes,
    file: 'file' in info ? info.file : undefined,
  })
}

async function getOrLoadPipeline(
  requestId: string,
  localFilesOnly: boolean
): Promise<AutomaticSpeechRecognitionPipeline> {
  if (recognizerPromise) {
    return recognizerPromise
  }

  fileProgressMap.clear()
  activeFetchController = new AbortController()
  activeLocalOnly = localFilesOnly
  configureWhisperEnv(env, workerOrigin, localFilesOnly)

  const loadPromise = pipeline('automatic-speech-recognition', WHISPER_MODEL_ID, {
    device: 'wasm',
    dtype: 'q8',
    local_files_only: localFilesOnly,
    progress_callback: (info) => reportProgress(requestId, info),
  })

  recognizerPromise = loadPromise
  try {
    const pipe = await loadPromise
    return pipe
  } catch (err) {
    recognizerPromise = null
    throw err
  } finally {
    activeFetchController = null
    activeLocalOnly = false
  }
}

export type WorkerInboundMessage =
  | { type: 'download'; requestId: string }
  | { type: 'cancel_download'; requestId: string }
  | { type: 'transcribe'; requestId: string; audio: Float32Array; localFilesOnly?: boolean }
  | { type: 'dispose' }

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data
  if (!msg) return

  if (msg.type === 'cancel_download') {
    activeFetchController?.abort()
    activeFetchController = null
    recognizerPromise = null
    self.postMessage({ type: 'cancelled', requestId: msg.requestId })
    return
  }

  if (msg.type === 'dispose') {
    const current = recognizerPromise
    recognizerPromise = null
    if (current) {
      await current.then((p) => p.dispose()).catch(() => {})
    }
    return
  }

  if (msg.type === 'download') {
    try {
      await getOrLoadPipeline(msg.requestId, false)
      self.postMessage({ type: 'ready', requestId: msg.requestId })
    } catch (err: unknown) {
      const aborted = activeFetchController === null && err instanceof DOMException && err.name === 'AbortError'
      if (aborted) {
        self.postMessage({ type: 'cancelled', requestId: msg.requestId })
      } else {
        self.postMessage({
          type: 'error',
          requestId: msg.requestId,
          error: err instanceof Error ? err.message : 'Model download failed.',
        })
      }
    }
    return
  }

  if (msg.type === 'transcribe') {
    try {
      const pipe = await getOrLoadPipeline(msg.requestId, msg.localFilesOnly !== false)
      const output = await pipe(msg.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
      })
      const text = Array.isArray(output)
        ? output.map((o) => o.text).join(' ').trim()
        : (output.text ?? '').trim()
      self.postMessage({ type: 'result', requestId: msg.requestId, text })
    } catch (err: unknown) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        error: err instanceof Error ? err.message : 'Offline transcription failed.',
      })
    }
  }
}
