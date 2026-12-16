import { isNativePlatform } from './native/platform'
import { nativeShareFile } from './native/share'

export type DownloadOrShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/**
 * Triggers native share sheet or downloads a Blob to the user's device.
 */
export async function downloadOrShareFile(
  filename: string,
  blob: Blob
): Promise<DownloadOrShareOutcome> {
  if (isNativePlatform()) {
    const outcome = await nativeShareFile(filename, blob, 'Trinqle Export')
    if (outcome !== 'unsupported') {
      return outcome
    }
  }

  const file = new File([blob], filename, { type: blob.type })

  if (
    typeof navigator !== 'undefined' &&
    navigator.canShare &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: filename,
        text: 'Trinqle Export',
      })
      return 'shared'
    } catch (err: unknown) {
      if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}
