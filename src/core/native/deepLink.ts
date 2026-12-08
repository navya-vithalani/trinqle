export type TrinqleDeepLinkRoute = { route: 'capture' }

/**
 * Parses incoming app/widget deep links (e.g. `trinqle://capture`).
 */
export function parseTrinqleDeepLink(
  rawUrl: string | null | undefined
): TrinqleDeepLinkRoute | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol.toLowerCase() !== 'trinqle:') return null
    const host = parsed.hostname.toLowerCase()
    const path = parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase()
    if (host === 'capture' || (!host && path === 'capture')) {
      return { route: 'capture' }
    }
    return null
  } catch {
    if (/^trinqle:\/\/capture(?:[/?#]|$)/i.test(trimmed)) {
      return { route: 'capture' }
    }
    return null
  }
}
