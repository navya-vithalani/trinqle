import type { Theme } from '../themes/types'

interface FontSpec {
  family: string
  weight: 400 | 500 | 600 | 700
  loadUrl: () => Promise<{ default: string }>
}

const FONT_CATALOG: Record<string, FontSpec[]> = {
  Comfortaa: [
    {
      family: 'Comfortaa',
      weight: 400,
      loadUrl: () => import('@fontsource/comfortaa/files/comfortaa-latin-400-normal.woff2?url'),
    },
    {
      family: 'Comfortaa',
      weight: 700,
      loadUrl: () => import('@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff2?url'),
    },
  ],
  Fredoka: [
    {
      family: 'Fredoka',
      weight: 400,
      loadUrl: () => import('@fontsource/fredoka/files/fredoka-latin-400-normal.woff2?url'),
    },
    {
      family: 'Fredoka',
      weight: 700,
      loadUrl: () => import('@fontsource/fredoka/files/fredoka-latin-700-normal.woff2?url'),
    },
  ],
  Orbitron: [
    {
      family: 'Orbitron',
      weight: 400,
      loadUrl: () => import('@fontsource/orbitron/files/orbitron-latin-400-normal.woff2?url'),
    },
    {
      family: 'Orbitron',
      weight: 700,
      loadUrl: () => import('@fontsource/orbitron/files/orbitron-latin-700-normal.woff2?url'),
    },
  ],
  Rajdhani: [
    {
      family: 'Rajdhani',
      weight: 400,
      loadUrl: () => import('@fontsource/rajdhani/files/rajdhani-latin-400-normal.woff2?url'),
    },
    {
      family: 'Rajdhani',
      weight: 700,
      loadUrl: () => import('@fontsource/rajdhani/files/rajdhani-latin-700-normal.woff2?url'),
    },
  ],
  'Playfair Display': [
    {
      family: 'Playfair Display',
      weight: 400,
      loadUrl: () =>
        import('@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url'),
    },
    {
      family: 'Playfair Display',
      weight: 700,
      loadUrl: () =>
        import('@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url'),
    },
  ],
  'Space Grotesk': [
    {
      family: 'Space Grotesk',
      weight: 400,
      loadUrl: () =>
        import('@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff2?url'),
    },
    {
      family: 'Space Grotesk',
      weight: 700,
      loadUrl: () =>
        import('@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2?url'),
    },
  ],
  Inter: [
    {
      family: 'Inter',
      weight: 400,
      loadUrl: () => import('@fontsource/inter/files/inter-latin-400-normal.woff2?url'),
    },
    {
      family: 'Inter',
      weight: 700,
      loadUrl: () => import('@fontsource/inter/files/inter-latin-700-normal.woff2?url'),
    },
  ],
  Bangers: [
    {
      family: 'Bangers',
      weight: 400,
      loadUrl: () => import('@fontsource/bangers/files/bangers-latin-400-normal.woff2?url'),
    },
  ],
  'Pixelify Sans': [
    {
      family: 'Pixelify Sans',
      weight: 400,
      loadUrl: () =>
        import('@fontsource/pixelify-sans/files/pixelify-sans-latin-400-normal.woff2?url'),
    },
    {
      family: 'Pixelify Sans',
      weight: 700,
      loadUrl: () =>
        import('@fontsource/pixelify-sans/files/pixelify-sans-latin-700-normal.woff2?url'),
    },
  ],
  Caveat: [
    {
      family: 'Caveat',
      weight: 400,
      loadUrl: () => import('@fontsource/caveat/files/caveat-latin-400-normal.woff2?url'),
    },
    {
      family: 'Caveat',
      weight: 500,
      loadUrl: () => import('@fontsource/caveat/files/caveat-latin-500-normal.woff2?url'),
    },
    {
      family: 'Caveat',
      weight: 600,
      loadUrl: () => import('@fontsource/caveat/files/caveat-latin-600-normal.woff2?url'),
    },
    {
      family: 'Caveat',
      weight: 700,
      loadUrl: () => import('@fontsource/caveat/files/caveat-latin-700-normal.woff2?url'),
    },
  ],
  'Dancing Script': [
    {
      family: 'Dancing Script',
      weight: 400,
      loadUrl: () =>
        import('@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff2?url'),
    },
    {
      family: 'Dancing Script',
      weight: 700,
      loadUrl: () =>
        import('@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2?url'),
    },
  ],
  Kalam: [
    {
      family: 'Kalam',
      weight: 400,
      loadUrl: () => import('@fontsource/kalam/files/kalam-latin-400-normal.woff2?url'),
    },
    {
      family: 'Kalam',
      weight: 700,
      loadUrl: () => import('@fontsource/kalam/files/kalam-latin-700-normal.woff2?url'),
    },
  ],
  'Patrick Hand': [
    {
      family: 'Patrick Hand',
      weight: 400,
      loadUrl: () =>
        import('@fontsource/patrick-hand/files/patrick-hand-latin-400-normal.woff2?url'),
    },
  ],
  Lora: [
    {
      family: 'Lora',
      weight: 400,
      loadUrl: () => import('@fontsource/lora/files/lora-latin-400-normal.woff2?url'),
    },
    {
      family: 'Lora',
      weight: 700,
      loadUrl: () => import('@fontsource/lora/files/lora-latin-700-normal.woff2?url'),
    },
  ],
}

const fontDataUrlCache = new Map<string, string>()

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

async function resolveWoff2DataUrl(spec: FontSpec): Promise<string | null> {
  const cacheKey = `${spec.family}-${spec.weight}`
  const cached = fontDataUrlCache.get(cacheKey)
  if (cached) return cached

  try {
    const mod = await spec.loadUrl()
    const url = mod.default
    if (url.startsWith('data:')) {
      fontDataUrlCache.set(cacheKey, url)
      return url
    }
    if (typeof fetch !== 'function') return null
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    const b64 = `data:font/woff2;base64,${arrayBufferToBase64(buf)}`
    fontDataUrlCache.set(cacheKey, b64)
    return b64
  } catch {
    return null
  }
}

export function getThemeEmbeddedFontFamilies(theme: Theme): string[] {
  const combined = `${theme.tokens.type.fontDisplay} ${theme.tokens.type.fontSubtitle || ''} ${theme.tokens.type.fontBody} ${theme.book?.fontTitle || ''} ${theme.book?.fontSubtitle || ''} ${theme.book?.fontBody || ''}`
  return Object.keys(FONT_CATALOG).filter((family) => combined.includes(family))
}

/**
 * Generates self-contained `@font-face` CSS rules with embedded base64 `.woff2` font
 * data so exported HTML storybooks work completely offline with zero external requests.
 */
export async function buildEmbeddedThemeFontCss(theme: Theme): Promise<string> {
  const families = getThemeEmbeddedFontFamilies(theme)
  if (families.length === 0) return ''

  const rules: string[] = []
  for (const family of families) {
    const specs = FONT_CATALOG[family] || []
    for (const spec of specs) {
      const dataUrl = await resolveWoff2DataUrl(spec)
      if (!dataUrl) continue
      rules.push(
        `@font-face {\n  font-family: '${spec.family}';\n  font-style: normal;\n  font-weight: ${spec.weight};\n  font-display: swap;\n  src: url('${dataUrl}') format('woff2');\n}`
      )
    }
  }
  return rules.join('\n')
}
