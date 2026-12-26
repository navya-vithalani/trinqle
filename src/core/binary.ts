export function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64
  const binary = atob(clean)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

export function isBlobLike(val: unknown): val is Blob {
  if (!val || typeof val !== 'object') return false
  if (typeof Blob !== 'undefined' && val instanceof Blob) return true
  const tag = Object.prototype.toString.call(val)
  if (tag === '[object Blob]' || tag === '[object File]') return true
  const candidate = val as { size?: unknown; type?: unknown; arrayBuffer?: unknown; slice?: unknown }
  return (
    typeof candidate.size === 'number' &&
    typeof candidate.type === 'string' &&
    (typeof candidate.arrayBuffer === 'function' || typeof candidate.slice === 'function')
  )
}

export async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer())
  }
  if (typeof FileReader !== 'undefined') {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob bytes'))
      reader.readAsArrayBuffer(blob)
    })
  }
  return new Uint8Array(await new Response(blob).arrayBuffer())
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader()
      reader.onload = () => {
        const result = String(reader.result || '')
        const commaIdx = result.indexOf(',')
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
      }
      reader.onerror = () => reject(reader.error ?? new Error('Failed to encode blob as base64'))
      reader.readAsDataURL(blob)
      return
    }
    blobToUint8Array(blob)
      .then((bytes) => resolve(uint8ToBase64(bytes)))
      .catch(reject)
  })
}

export function formatBytes(bytes: number | null | undefined, nullLabel = '0 B'): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return nullLabel
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
