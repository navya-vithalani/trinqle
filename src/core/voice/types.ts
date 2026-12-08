export type VoiceMode = 'off' | 'offline' | 'online_first'

export type VoiceCloudProvider = 'deepgram' | 'groq'

export type VoiceLocalProvider = 'device' | 'whisper'

export type VoiceEngineId = 'local' | 'deepgram' | 'groq'

export type MicPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown'

export type OfflineModelStatus =
  | 'not_downloaded'
  | 'downloading'
  | 'ready'
  | 'error'

export interface OfflineModelProgress {
  status: OfflineModelStatus
  progressPct: number // 0..100
  loadedBytes?: number
  totalBytes?: number
  file?: string
  error?: string
}

export interface VoiceRecordingResult {
  blob: Blob
  mimeType: string
  durationMs: number
}

export interface VoiceTranscriptionSuccess {
  ok: true
  text: string
  engine: VoiceEngineId
  durationMs: number
  fellBackFromCloud: boolean
}

export type VoiceFailureReason =
  | 'voice_off'
  | 'local_model_missing'
  | 'device_speech_retry'
  | 'transcription_failed'
  | 'empty_audio'
  | 'cancelled'

export interface VoiceTranscriptionFailure {
  ok: false
  reason: VoiceFailureReason
  message: string
  lastEngineTried?: VoiceEngineId
  canOfferDownload?: boolean
  canSwitchEngine?: boolean
  canUseDeviceSpeech?: boolean
}

export type VoiceTranscriptionOutcome =
  | VoiceTranscriptionSuccess
  | VoiceTranscriptionFailure

export interface VoiceProviderErrorLike {
  code:
    | 'missing_key'
    | 'invalid_key'
    | 'rate_limited'
    | 'timeout'
    | 'network'
    | 'server_error'
    | 'model_missing'
    | 'cancelled'
    | 'unknown'
  message: string
  httpStatus?: number
}

export class VoiceProviderError extends Error implements VoiceProviderErrorLike {
  readonly code: VoiceProviderErrorLike['code']
  readonly httpStatus?: number

  constructor(
    code: VoiceProviderErrorLike['code'],
    message: string,
    httpStatus?: number
  ) {
    super(message)
    this.name = 'VoiceProviderError'
    this.code = code
    this.httpStatus = httpStatus
  }
}
