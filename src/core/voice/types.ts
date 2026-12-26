export type VoiceMode = 'off' | 'on'

export type VoiceProviderErrorCode =
  | 'permission_denied'
  | 'network'
  | 'language_unavailable'
  | 'busy'
  | 'unsupported'
  | 'cancelled'
  | 'unknown'

export class VoiceProviderError extends Error {
  readonly code: VoiceProviderErrorCode

  constructor(code: VoiceProviderErrorCode, message: string) {
    super(message)
    this.name = 'VoiceProviderError'
    this.code = code
  }
}
