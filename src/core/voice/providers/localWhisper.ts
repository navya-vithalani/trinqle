import { requestPersistentStorage } from '../../export'
import { decodeAudioBlobTo16kMono } from '../audio'
import {
  VoiceProviderError,
  type OfflineModelProgress,
  type OfflineModelStatus,
} from '../types'

export const OFFLINE_WHISPER_MODEL_ID = 'onnx-community/whisper-base.en'
export const OFFLINE_MODEL_APPROX_MB = 145
const TRANSFORMERS_CACHE_KEY = 'transformers-cache'
const MODEL_READY_STORAGE_KEY = 'trinqle_whisper_base_en_ready'

function readReadyFlag(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MODEL_READY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeReadyFlag(ready: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (ready) {
      localStorage.setItem(MODEL_READY_STORAGE_KEY, '1')
    } else {
      localStorage.removeItem(MODEL_READY_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

async function inspectModelCache(): Promise<{
  hasWeights: boolean
  cachedBytes: number
}> {
  if (typeof caches === 'undefined') {
    return { hasWeights: false, cachedBytes: 0 }
  }
  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_KEY)
    const keys = await cache.keys()
    const matching = keys.filter((req) => req.url.includes(OFFLINE_WHISPER_MODEL_ID))
    if (matching.length === 0) {
      return { hasWeights: false, cachedBytes: 0 }
    }
    let cachedBytes = 0
    let hasEncoder = false
    let hasDecoder = false
    let hasConfig = false
    let hasTokenizer = false
    for (const req of matching) {
      if (req.url.includes('encoder_model')) hasEncoder = true
      if (req.url.includes('decoder_model')) hasDecoder = true
      if (req.url.endsWith('/config.json')) hasConfig = true
      if (req.url.endsWith('/tokenizer.json')) hasTokenizer = true
      const resp = await cache.match(req)
      const lenHeader = resp?.headers.get('content-length')
      if (lenHeader && /^\d+$/.test(lenHeader)) {
        cachedBytes += Number(lenHeader)
      } else if (resp) {
        const buf = await resp.clone().arrayBuffer()
        cachedBytes += buf.byteLength
      }
    }
    return {
      hasWeights: hasEncoder && hasDecoder && hasConfig && hasTokenizer,
      cachedBytes,
    }
  } catch {
    return { hasWeights: false, cachedBytes: 0 }
  }
}

export async function getOfflineModelInfo(): Promise<{
  status: OfflineModelStatus
  cachedBytes: number
}> {
  const { hasWeights, cachedBytes } = await inspectModelCache()
  if (hasWeights && readReadyFlag()) {
    return { status: 'ready', cachedBytes }
  }
  if (hasWeights && cachedBytes > 50_000_000) {
    // Full weights are present in cache even if localStorage flag was cleared
    writeReadyFlag(true)
    return { status: 'ready', cachedBytes }
  }
  if (!hasWeights && readReadyFlag()) {
    writeReadyFlag(false)
  }
  return { status: 'not_downloaded', cachedBytes }
}

export async function isOfflineModelReady(): Promise<boolean> {
  const info = await getOfflineModelInfo()
  return info.status === 'ready'
}

export async function deleteOfflineModel(): Promise<void> {
  writeReadyFlag(false)
  if (sharedWorker) {
    sharedWorker.postMessage({ type: 'dispose' })
    sharedWorker.terminate()
    sharedWorker = null
  }
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_KEY)
    const keys = await cache.keys()
    await Promise.all(
      keys
        .filter((req) => req.url.includes(OFFLINE_WHISPER_MODEL_ID))
        .map((req) => cache.delete(req))
    )
  } catch {
    // Ignore cache delete errors
  }
}

interface WorkerOutboundMessage {
  type: 'progress' | 'ready' | 'result' | 'error' | 'cancelled'
  requestId?: string
  progressPct?: number
  loadedBytes?: number
  totalBytes?: number
  file?: string
  text?: string
  error?: string
}

let sharedWorker: Worker | null = null
let activeDownloadRequestId: string | null = null

function getOrCreateWorker(): Worker {
  if (sharedWorker) return sharedWorker
  if (typeof Worker === 'undefined') {
    throw new VoiceProviderError('unknown', 'Web Workers are not supported in this browser.')
  }
  sharedWorker = new Worker(new URL('./whisper.worker.ts', import.meta.url), {
    type: 'module',
  })
  return sharedWorker
}

function nextRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export async function downloadOfflineModel(
  onProgress?: (progress: OfflineModelProgress) => void
): Promise<void> {
  await requestPersistentStorage().catch(() => false)
  const worker = getOrCreateWorker()
  const requestId = nextRequestId()
  activeDownloadRequestId = requestId

  onProgress?.({ status: 'downloading', progressPct: 0 })

  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      if (activeDownloadRequestId === requestId) {
        activeDownloadRequestId = null
      }
    }

    const onMessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data
      if (!msg || msg.requestId !== requestId) return

      if (msg.type === 'progress') {
        onProgress?.({
          status: 'downloading',
          progressPct: msg.progressPct ?? 0,
          loadedBytes: msg.loadedBytes,
          totalBytes: msg.totalBytes,
          file: msg.file,
        })
      } else if (msg.type === 'ready') {
        writeReadyFlag(true)
        onProgress?.({ status: 'ready', progressPct: 100 })
        cleanup()
        resolve()
      } else if (msg.type === 'cancelled') {
        cleanup()
        reject(new VoiceProviderError('cancelled', 'Download cancelled.'))
      } else if (msg.type === 'error') {
        cleanup()
        const errMsg = msg.error || 'Failed to download offline speech model.'
        onProgress?.({ status: 'error', progressPct: 0, error: errMsg })
        reject(new VoiceProviderError('network', errMsg))
      }
    }

    const onError = (err: ErrorEvent) => {
      cleanup()
      const errMsg = err.message || 'Offline speech worker failed.'
      onProgress?.({ status: 'error', progressPct: 0, error: errMsg })
      reject(new VoiceProviderError('unknown', errMsg))
    }

    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.postMessage({ type: 'download', requestId })
  })
}

export function cancelOfflineModelDownload(): void {
  if (!sharedWorker || !activeDownloadRequestId) return
  sharedWorker.postMessage({
    type: 'cancel_download',
    requestId: activeDownloadRequestId,
  })
}

export async function transcribeWithLocalWhisper(
  audioBlob: Blob,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) {
    throw new VoiceProviderError('cancelled', 'Transcription cancelled.')
  }

  const ready = await isOfflineModelReady()
  if (!ready) {
    throw new VoiceProviderError('model_missing', 'Offline speech model is not downloaded.')
  }

  const audio = await decodeAudioBlobTo16kMono(audioBlob)
  if (signal?.aborted) {
    throw new VoiceProviderError('cancelled', 'Transcription cancelled.')
  }
  if (audio.length === 0) {
    return ''
  }

  const worker = getOrCreateWorker()
  const requestId = nextRequestId()

  return new Promise<string>((resolve, reject) => {
    const cleanup = () => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      signal?.removeEventListener('abort', onAbort)
    }

    const onAbort = () => {
      cleanup()
      reject(new VoiceProviderError('cancelled', 'Transcription cancelled.'))
    }

    const onMessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data
      if (!msg || msg.requestId !== requestId) return

      if (msg.type === 'result') {
        cleanup()
        resolve((msg.text ?? '').trim())
      } else if (msg.type === 'error') {
        cleanup()
        reject(
          new VoiceProviderError(
            'unknown',
            msg.error || 'Offline transcription failed.'
          )
        )
      }
    }

    const onError = (err: ErrorEvent) => {
      cleanup()
      reject(new VoiceProviderError('unknown', err.message || 'Offline transcription failed.'))
    }

    signal?.addEventListener('abort', onAbort, { once: true })
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.postMessage(
      { type: 'transcribe', requestId, audio, localFilesOnly: true },
      [audio.buffer]
    )
  })
}
