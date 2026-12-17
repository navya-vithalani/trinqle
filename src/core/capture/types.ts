export type CapturePermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported'
  | 'unknown'

export interface CapturePermissionsReport {
  microphone: CapturePermissionState
  camera: CapturePermissionState
  online: boolean
}

export interface CapturedPhotoResult {
  blob: Blob
  width: number
  height: number
  rawBytes: number
  compressedBytes: number
  elapsedMs: number
  source: 'camera' | 'gallery'
}

export interface RecordedVideoResult {
  blob: Blob
  mimeType: string
  durationMs: number
  sizeBytes: number
  elapsedMs: number
}

export interface RecordedAudioResult {
  blob: Blob
  mimeType: string
  durationMs: number
  sizeBytes: number
  elapsedMs: number
}

export interface StorageDiagnosticResult {
  nativeFilesystemTested: boolean
  nativeWriteReadDeleteOk: boolean | null
  nativeDetail: string
  usageBytes: number | null
  quotaBytes: number | null
  persisted: boolean | null
  elapsedMs: number
}
