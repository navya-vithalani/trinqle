import {
  VoiceProviderError,
  type VoiceCloudProvider,
  type VoiceLocalProvider,
  type VoiceMode,
  type VoiceTranscriptionOutcome,
} from './types'

export interface CloudVoiceProvider {
  transcribe: (audioBlob: Blob, apiKey: string, signal?: AbortSignal) => Promise<string>
}

export interface LocalVoiceProvider {
  isModelReady: () => Promise<boolean>
  transcribe: (audioBlob: Blob, signal?: AbortSignal) => Promise<string>
}

export interface VoiceChainConfig {
  mode: VoiceMode
  onlineEnabled: boolean
  cloudProvider?: VoiceCloudProvider
  deepgramApiKey?: string
  groqApiKey: string
  localProvider?: VoiceLocalProvider
  isOnline: boolean
  signal?: AbortSignal
  nowMs?: () => number
}

export interface VoiceChainProviders {
  deepgram?: CloudVoiceProvider
  cloud: CloudVoiceProvider
  local: LocalVoiceProvider
}

function isCancellationError(err: unknown): boolean {
  return err instanceof VoiceProviderError && err.code === 'cancelled'
}

/**
 * Pure transcription provider chain state machine:
 * - off -> prompts setup
 * - offline -> local Whisper only
 * - online_first -> Groq when online + opted-in + key present; silent fallback to local on any failure
 */
export async function transcribeWithChain(
  audioBlob: Blob,
  config: VoiceChainConfig,
  providers: VoiceChainProviders
): Promise<VoiceTranscriptionOutcome> {
  const now = config.nowMs ?? Date.now
  const startedAt = now()

  if (config.mode === 'off') {
    return {
      ok: false,
      reason: 'voice_off',
      message: 'Set up voice dictation in Settings first.',
    }
  }

  if (audioBlob.size === 0) {
    return {
      ok: false,
      reason: 'empty_audio',
      message: 'No audio was captured. Try recording again.',
    }
  }

  let fellBackFromCloud = false
  const selectedCloud: VoiceCloudProvider = config.cloudProvider ?? 'groq'
  const selectedLocal: VoiceLocalProvider = config.localProvider ?? 'whisper'

  if (config.mode === 'online_first') {
    const useDeepgram = selectedCloud === 'deepgram' && Boolean(providers.deepgram)
    const activeCloudKey = useDeepgram ? (config.deepgramApiKey ?? '') : config.groqApiKey
    const activeCloudEngine = useDeepgram ? 'deepgram' : 'groq'
    const activeCloudProvider = useDeepgram ? providers.deepgram! : providers.cloud

    const canTryCloud =
      config.isOnline &&
      config.onlineEnabled &&
      activeCloudKey.trim().length > 0

    if (canTryCloud) {
      try {
        const text = await activeCloudProvider.transcribe(
          audioBlob,
          activeCloudKey,
          config.signal
        )
        return {
          ok: true,
          text,
          engine: activeCloudEngine,
          durationMs: Math.max(0, now() - startedAt),
          fellBackFromCloud: false,
        }
      } catch (err: unknown) {
        if (config.signal?.aborted || isCancellationError(err)) {
          return {
            ok: false,
            reason: 'cancelled',
            message: 'Transcription cancelled.',
            lastEngineTried: activeCloudEngine,
          }
        }
        // Network error, timeout, auth/rate limit falls back silently to local
        fellBackFromCloud = true
      }
    } else {
      fellBackFromCloud = true
    }
  }

  if (selectedLocal === 'device') {
    // Device OS speech recognition operates on live mic audio rather than pre-recorded Blobs.
    // Check if Whisper is already downloaded as a silent backup for recorded audio; otherwise ask cleanly.
    const whisperReady = await providers.local.isModelReady()
    if (!whisperReady) {
      return {
        ok: false,
        reason: 'device_speech_retry',
        message: fellBackFromCloud
          ? 'Could not reach cloud transcription — tap Speak offline to use Device Speech.'
          : 'Device speech listens live — tap Speak offline to dictate directly.',
        lastEngineTried: 'local',
        canUseDeviceSpeech: true,
        canOfferDownload: false,
        canSwitchEngine: true,
      }
    }
  }

  // Local offline engine path (either 'offline' mode or fallback from 'online_first')
  const modelReady = await providers.local.isModelReady()
  if (!modelReady) {
    return {
      ok: false,
      reason: 'local_model_missing',
      message: fellBackFromCloud
        ? 'Could not reach online transcription, and the offline model is not downloaded yet.'
        : 'The offline speech model is not downloaded yet.',
      lastEngineTried: 'local',
      canOfferDownload: true,
      canSwitchEngine: config.mode === 'offline',
    }
  }

  try {
    const text = await providers.local.transcribe(audioBlob, config.signal)
    return {
      ok: true,
      text,
      engine: 'local',
      durationMs: Math.max(0, now() - startedAt),
      fellBackFromCloud,
    }
  } catch (err: unknown) {
    if (config.signal?.aborted || isCancellationError(err)) {
      return {
        ok: false,
        reason: 'cancelled',
        message: 'Transcription cancelled.',
        lastEngineTried: 'local',
      }
    }
    if (err instanceof VoiceProviderError && err.code === 'model_missing') {
      return {
        ok: false,
        reason: 'local_model_missing',
        message: 'The offline speech model is not downloaded yet.',
        lastEngineTried: 'local',
        canOfferDownload: true,
        canSwitchEngine: config.mode === 'offline',
      }
    }
    return {
      ok: false,
      reason: 'transcription_failed',
      message:
        err instanceof Error && err.message
          ? err.message
          : 'Could not turn that recording into text.',
      lastEngineTried: 'local',
      canSwitchEngine: true,
    }
  }
}
