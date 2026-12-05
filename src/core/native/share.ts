import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { isNativePlatform } from './platform'

const BASE64_CHUNK_SIZE = 0x8000

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + BASE64_CHUNK_SIZE, bytes.length))
    let chunk = ''
    for (let j = 0; j < slice.length; j++) {
      chunk += String.fromCharCode(slice[j])
    }
    binary += chunk
  }
  return btoa(binary)
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').trim()
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64')
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  }
  const binary = atob(clean)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function sanitizeShareFilename(filename: string): string {
  const base = filename.replace(/[/\\?%*:|"<>]/g, '_').trim()
  return base || 'trinqle_export.bin'
}

/**
 * Writes an export blob into the native cache directory and opens the Android/iOS Share sheet.
 */
export async function nativeShareFile(
  filename: string,
  blob: Blob,
  text?: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!isNativePlatform()) return 'unsupported'

  const safeName = sanitizeShareFilename(filename)
  const path = `share/${safeName}`
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const base64 = uint8ArrayToBase64(bytes)

  await Filesystem.writeFile({
    path,
    data: base64,
    directory: Directory.Cache,
    recursive: true,
  })

  const { uri } = await Filesystem.getUri({
    path,
    directory: Directory.Cache,
  })

  try {
    await Share.share({
      title: safeName,
      text: text || 'Trinqle Export',
      files: [uri],
      dialogTitle: safeName,
    })
    return 'shared'
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
    if (
      (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') ||
      msg.includes('cancel') ||
      msg.includes('dismiss')
    ) {
      return 'cancelled'
    }
    throw err
  }
}
