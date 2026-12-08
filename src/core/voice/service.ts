import { loadAppSettings } from '../settings'
import { transcribeWithChain } from './chain'
import { transcribeWithDeepgram } from './providers/deepgram'
import { transcribeWithGroq } from './providers/groq'
import {
  isOfflineModelReady,
  transcribeWithLocalWhisper,
} from './providers/localWhisper'
import type { VoiceEngineId, VoiceLocalProvider, VoiceTranscriptionOutcome } from './types'

export interface TranscribeVoiceOptions {
  signal?: AbortSignal
  forceEngine?: VoiceEngineId
  forceLocalProvider?: VoiceLocalProvider
}

/**
 * Runs the configured voice transcription chain using live device settings
 * and browser network status.
 */
export async function transcribeWithDeviceVoice(
  audioBlob: Blob,
  options: TranscribeVoiceOptions = {}
): Promise<VoiceTranscriptionOutcome> {
  const settings = await loadAppSettings()
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true

  const mode =
    options.forceEngine === 'local'
      ? 'offline'
      : options.forceEngine === 'groq' || options.forceEngine === 'deepgram'
        ? 'online_first'
        : settings.voiceMode

  const onlineEnabled =
    options.forceEngine === 'groq' || options.forceEngine === 'deepgram'
      ? true
      : Boolean(settings.voiceOnlineEnabled)

  const cloudProvider =
    options.forceEngine === 'groq'
      ? 'groq'
      : options.forceEngine === 'deepgram'
        ? 'deepgram'
        : settings.voiceCloudProvider

  const localProvider = options.forceLocalProvider ?? settings.voiceLocalProvider

  return transcribeWithChain(
    audioBlob,
    {
      mode,
      onlineEnabled,
      cloudProvider,
      deepgramApiKey: settings.voiceDeepgramApiKey ?? '',
      groqApiKey: settings.voiceGroqApiKey ?? '',
      localProvider,
      isOnline,
      signal: options.signal,
    },
    {
      deepgram: {
        transcribe: (blob, apiKey, signal) =>
          transcribeWithDeepgram(blob, { apiKey, signal }),
      },
      cloud: {
        transcribe: (blob, apiKey, signal) =>
          transcribeWithGroq(blob, { apiKey, signal }),
      },
      local: {
        isModelReady: isOfflineModelReady,
        transcribe: (blob, signal) => transcribeWithLocalWhisper(blob, signal),
      },
    }
  )
}
