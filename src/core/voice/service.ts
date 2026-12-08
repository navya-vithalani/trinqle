import { loadAppSettings } from '../settings'
import { transcribeWithChain } from './chain'
import { transcribeWithGroq } from './providers/groq'
import {
  isOfflineModelReady,
  transcribeWithLocalWhisper,
} from './providers/localWhisper'
import type { VoiceEngineId, VoiceTranscriptionOutcome } from './types'

export interface TranscribeVoiceOptions {
  signal?: AbortSignal
  forceEngine?: VoiceEngineId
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
      : options.forceEngine === 'groq'
        ? 'online_first'
        : settings.voiceMode

  const onlineEnabled =
    options.forceEngine === 'groq' ? true : Boolean(settings.voiceOnlineEnabled)

  return transcribeWithChain(
    audioBlob,
    {
      mode,
      onlineEnabled,
      groqApiKey: settings.voiceGroqApiKey ?? '',
      isOnline,
      signal: options.signal,
    },
    {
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
