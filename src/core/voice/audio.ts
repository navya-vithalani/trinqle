export const WHISPER_SAMPLE_RATE = 16000

/**
 * Pure linear resampler from `fromRate` Hz to `toRate` Hz (defaults to 16000 Hz).
 * Deterministic and runnable without browser audio APIs for unit testing.
 */
export function resampleLinear(
  samples: Float32Array,
  fromRate: number,
  toRate: number = WHISPER_SAMPLE_RATE
): Float32Array {
  if (samples.length === 0 || fromRate <= 0 || toRate <= 0) {
    return new Float32Array(0)
  }
  if (fromRate === toRate) {
    return new Float32Array(samples)
  }

  const ratio = fromRate / toRate
  const targetLength = Math.max(1, Math.round(samples.length / ratio))
  const out = new Float32Array(targetLength)

  for (let i = 0; i < targetLength; i++) {
    const srcPos = i * ratio
    const idx = Math.floor(srcPos)
    const frac = srcPos - idx
    const s0 = samples[Math.min(idx, samples.length - 1)]
    const s1 = samples[Math.min(idx + 1, samples.length - 1)]
    out[i] = s0 + (s1 - s0) * frac
  }

  return out
}

/**
 * Mixes an AudioBuffer's channels down to a single mono Float32Array.
 */
export function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const numChannels = audioBuffer.numberOfChannels
  const length = audioBuffer.length
  if (numChannels <= 0 || length === 0) {
    return new Float32Array(0)
  }
  if (numChannels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0))
  }

  const mono = new Float32Array(length)
  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i]
    }
  }
  const scale = 1 / numChannels
  for (let i = 0; i < length; i++) {
    mono[i] *= scale
  }
  return mono
}

/**
 * Decodes an encoded audio Blob (WebM/Opus, MP4, WAV, etc.) using AudioContext
 * and resamples it to 16 kHz mono Float32Array via OfflineAudioContext.
 */
export async function decodeAudioBlobTo16kMono(blob: Blob): Promise<Float32Array> {
  if (typeof AudioContext === 'undefined') {
    throw new Error('AudioContext is not available in this environment.')
  }

  const arrayBuffer = await blob.arrayBuffer()
  const audioCtx = new AudioContext()
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0))
    const mono = mixAudioBufferToMono(decoded)
    if (mono.length === 0) {
      return new Float32Array(0)
    }
    if (decoded.sampleRate === WHISPER_SAMPLE_RATE) {
      return mono
    }

    if (typeof OfflineAudioContext !== 'undefined') {
      const targetLength = Math.max(
        1,
        Math.ceil((decoded.length * WHISPER_SAMPLE_RATE) / decoded.sampleRate)
      )
      const offlineCtx = new OfflineAudioContext(1, targetLength, WHISPER_SAMPLE_RATE)
      const monoBuffer = offlineCtx.createBuffer(1, mono.length, decoded.sampleRate)
      monoBuffer.copyToChannel(new Float32Array(mono), 0)
      const source = offlineCtx.createBufferSource()
      source.buffer = monoBuffer
      source.connect(offlineCtx.destination)
      source.start(0)
      const rendered = await offlineCtx.startRendering()
      return new Float32Array(rendered.getChannelData(0))
    }

    return resampleLinear(mono, decoded.sampleRate, WHISPER_SAMPLE_RATE)
  } finally {
    await audioCtx.close().catch(() => {})
  }
}
