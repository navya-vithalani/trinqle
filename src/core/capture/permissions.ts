import type { CapturePermissionState, CapturePermissionsReport } from './types'

async function querySinglePermission(
  name: 'microphone' | 'camera'
): Promise<CapturePermissionState> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported'
  }
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({
        name: name as PermissionName,
      })
      if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
        return status.state
      }
    }
  } catch {
    // WebView may not expose permissions.query for camera/microphone
  }
  return 'unknown'
}

export async function getPermissionStates(): Promise<CapturePermissionsReport> {
  const [microphone, camera] = await Promise.all([
    querySinglePermission('microphone'),
    querySinglePermission('camera'),
  ])
  const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  return { microphone, camera, online }
}
