import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const logoSvgPath = path.join(rootDir, 'public', 'icons', 'logo.svg')
const badgeSvgPath = path.join(rootDir, 'public', 'icons', 'badge.svg')
const charactersDir = path.join(rootDir, 'src', 'characters')

const WIDGET_CHARACTER_IDS = [
  'white-cat',
  'cookie-man',
  'spider',
  'doll',
  'mouse',
  'unicorn',
  'rabbit',
]

// Android launcher densities:
// - Adaptive foreground & background use 108dp base (xxxhdpi = 432px)
// - Legacy launcher uses 48dp base (xxxhdpi = 192px)
const LAUNCHER_DENSITIES = [
  { density: 'mdpi', adaptivePx: 108, legacyPx: 48 },
  { density: 'hdpi', adaptivePx: 162, legacyPx: 72 },
  { density: 'xhdpi', adaptivePx: 216, legacyPx: 96 },
  { density: 'xxhdpi', adaptivePx: 324, legacyPx: 144 },
  { density: 'xxxhdpi', adaptivePx: 432, legacyPx: 192 },
]

// Android Splash densities matching Capacitor SplashScreen expectations
const SPLASH_SPECS = [
  { dir: 'drawable', width: 480, height: 800, night: false },
  { dir: 'drawable-night', width: 480, height: 800, night: true },
  { dir: 'drawable-port-mdpi', width: 320, height: 480, night: false },
  { dir: 'drawable-port-hdpi', width: 480, height: 800, night: false },
  { dir: 'drawable-port-xhdpi', width: 720, height: 1280, night: false },
  { dir: 'drawable-port-xxhdpi', width: 960, height: 1600, night: false },
  { dir: 'drawable-port-xxxhdpi', width: 1280, height: 1920, night: false },
  { dir: 'drawable-land-mdpi', width: 480, height: 320, night: false },
  { dir: 'drawable-land-hdpi', width: 800, height: 480, night: false },
  { dir: 'drawable-land-xhdpi', width: 1280, height: 720, night: false },
  { dir: 'drawable-land-xxhdpi', width: 1600, height: 960, night: false },
  { dir: 'drawable-land-xxxhdpi', width: 1920, height: 1280, night: false },
  { dir: 'drawable-port-night-mdpi', width: 320, height: 480, night: true },
  { dir: 'drawable-port-night-hdpi', width: 480, height: 800, night: true },
  { dir: 'drawable-port-night-xhdpi', width: 720, height: 1280, night: true },
  { dir: 'drawable-port-night-xxhdpi', width: 960, height: 1600, night: true },
  { dir: 'drawable-port-night-xxxhdpi', width: 1280, height: 1920, night: true },
  { dir: 'drawable-land-night-mdpi', width: 480, height: 320, night: true },
  { dir: 'drawable-land-night-hdpi', width: 800, height: 480, night: true },
  { dir: 'drawable-land-night-xhdpi', width: 1280, height: 720, night: true },
  { dir: 'drawable-land-night-xxhdpi', width: 1600, height: 960, night: true },
  { dir: 'drawable-land-night-xxxhdpi', width: 1920, height: 1280, night: true },
]

function extractBackgroundFill(svgContent, fallback = '#c9b3f5') {
  const match = svgContent.match(/<rect\b[^>]*\bfill=(?:'|")([^'"]+)(?:'|")[^>]*>/i)
  if (match && match[1] && match[1].toLowerCase() !== 'none') {
    return { color: match[1], fullRectMatch: match[0] }
  }
  return { color: fallback, fullRectMatch: null }
}

const ADAPTIVE_ICON_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`

async function generateAndroidLauncherIcons(resDir, trimmedArtworkBuf, bgColor) {
  // 1. Clean adaptive XMLs (no <inset android:inset="16.7%"> shrinkage!)
  const anyDpiDir = path.join(resDir, 'mipmap-anydpi-v26')
  fs.mkdirSync(anyDpiDir, { recursive: true })
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), ADAPTIVE_ICON_XML, 'utf8')
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), ADAPTIVE_ICON_XML, 'utf8')

  for (const { density, adaptivePx, legacyPx } of LAUNCHER_DENSITIES) {
    const mipmapDir = path.join(resDir, `mipmap-${density}`)
    fs.mkdirSync(mipmapDir, { recursive: true })

    // Solid background at full 108dp adaptive size
    await sharp({
      create: { width: adaptivePx, height: adaptivePx, channels: 4, background: bgColor },
    })
      .png()
      .toFile(path.join(mipmapDir, 'ic_launcher_background.png'))

    // Crisp foreground: tight artwork occupies ~64% of the 108dp frame (inside Android's 66dp/108dp safe keyline)
    const fgTarget = Math.max(1, Math.round(adaptivePx * 0.64))
    const fgArt = await sharp(trimmedArtworkBuf)
      .resize(fgTarget, fgTarget, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
    await sharp({
      create: {
        width: adaptivePx,
        height: adaptivePx,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: fgArt, gravity: 'center' }])
      .png()
      .toFile(path.join(mipmapDir, 'ic_launcher_foreground.png'))

    // Legacy square & round launcher icons (48dp) with balanced 74% inner art
    const legacyTarget = Math.max(1, Math.round(legacyPx * 0.74))
    const legacyArt = await sharp(trimmedArtworkBuf)
      .resize(legacyTarget, legacyTarget, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer()

    const legacySquareBuf = await sharp({
      create: { width: legacyPx, height: legacyPx, channels: 4, background: bgColor },
    })
      .composite([{ input: legacyArt, gravity: 'center' }])
      .png()
      .toBuffer()

    await sharp(legacySquareBuf).png().toFile(path.join(mipmapDir, 'ic_launcher.png'))

    const circleMaskSvg = `<svg width="${legacyPx}" height="${legacyPx}" xmlns="http://www.w3.org/2000/svg"><circle cx="${legacyPx / 2}" cy="${legacyPx / 2}" r="${legacyPx / 2}" fill="#ffffff"/></svg>`
    await sharp(legacySquareBuf)
      .composite([{ input: Buffer.from(circleMaskSvg), blend: 'dest-in' }])
      .png()
      .toFile(path.join(mipmapDir, 'ic_launcher_round.png'))
  }
}

async function generateAndroidSplashes(resDir, trimmedArtworkBuf) {
  for (const spec of SPLASH_SPECS) {
    const outDir = path.join(resDir, spec.dir)
    fs.mkdirSync(outDir, { recursive: true })
    const shortest = Math.min(spec.width, spec.height)
    const artSize = Math.max(64, Math.round(shortest * 0.34))
    const artPng = await sharp(trimmedArtworkBuf)
      .resize(artSize, artSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()

    await sharp({
      create: {
        width: spec.width,
        height: spec.height,
        channels: 4,
        background: spec.night ? '#261b21' : '#fff3f6',
      },
    })
      .composite([{ input: artPng, gravity: 'center' }])
      .png()
      .toFile(path.join(outDir, 'splash.png'))
  }
}

async function main() {
  if (!fs.existsSync(logoSvgPath)) {
    throw new Error(`Missing main logo SVG at ${logoSvgPath}`)
  }

  const androidRoot = path.join(rootDir, 'android')
  const resDir = path.join(androidRoot, 'app', 'src', 'main', 'res')
  if (!fs.existsSync(androidRoot)) {
    return
  }

  const logoSvg = fs.readFileSync(logoSvgPath, 'utf8')
  const { color: bgColor, fullRectMatch } = extractBackgroundFill(logoSvg)

  // Rasterize high-DPI artwork without outer background rect, then trim transparent margins
  // once so we avoid double/triple padding on Android adaptive icons.
  const fgSvg = fullRectMatch ? logoSvg.replace(fullRectMatch, '') : logoSvg
  const trimmedArtworkBuf = await sharp(Buffer.from(fgSvg), { density: 300 })
    .resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .trim()
    .png()
    .toBuffer()

  await generateAndroidLauncherIcons(resDir, trimmedArtworkBuf, bgColor)
  await generateAndroidSplashes(resDir, trimmedArtworkBuf)

  // Monochrome Android notification small icon (ic_stat_trinqle.png)
  if (fs.existsSync(badgeSvgPath)) {
    const badgeSvg = fs.readFileSync(badgeSvgPath)
    const densities = [
      ['drawable-mdpi', 24],
      ['drawable-hdpi', 36],
      ['drawable-xhdpi', 48],
      ['drawable-xxhdpi', 72],
      ['drawable-xxxhdpi', 96],
    ]
    for (const [dir, size] of densities) {
      const outDir = path.join(resDir, dir)
      fs.mkdirSync(outDir, { recursive: true })
      await sharp(badgeSvg).resize(size, size).png().toFile(path.join(outDir, 'ic_stat_trinqle.png'))
    }
  }

  // Pre-rendered neutral character PNGs, stage pattern tiles & widget preview for Android 2x2 widget
  const nodpiDir = path.join(resDir, 'drawable-nodpi')
  fs.mkdirSync(nodpiDir, { recursive: true })

  const WIDGET_PATTERN_SVGS = {
    paws: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g fill="#ffffff"><circle cx="16" cy="18" r="3"/><circle cx="11" cy="12" r="1.4"/><circle cx="16" cy="10" r="1.4"/><circle cx="21" cy="12" r="1.4"/></g></svg>`,
    sprinkles: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="8" x2="11" y2="11"/><line x1="20" y1="6" x2="23" y2="12"/><line x1="12" y1="22" x2="17" y2="20"/><line x1="25" y1="22" x2="28" y2="27"/></g></svg>`,
    webs: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g stroke="#ffffff" stroke-width="1" fill="none"><circle cx="16" cy="16" r="10" stroke-dasharray="2 3"/><line x1="0" y1="16" x2="32" y2="16" stroke-opacity="0.5"/><line x1="16" y1="0" x2="16" y2="32" stroke-opacity="0.5"/></g></svg>`,
    lace: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g stroke="#ffffff" stroke-width="1.2" fill="none"><circle cx="16" cy="16" r="5"/><circle cx="0" cy="0" r="4"/><circle cx="32" cy="0" r="4"/><circle cx="0" cy="32" r="4"/><circle cx="32" cy="32" r="4"/></g></svg>`,
    dots: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g fill="#ffffff"><circle cx="8" cy="10" r="2"/><circle cx="22" cy="24" r="2.8"/><circle cx="24" cy="8" r="1.2"/></g></svg>`,
    stars: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g fill="#ffffff"><path d="M16 7 L17.6 13.4 L24 15 L17.6 16.6 L16 23 L14.4 16.6 L8 15 L14.4 13.4 Z"/></g></svg>`,
    clouds: `<svg width="64" height="64" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><g fill="#ffffff"><circle cx="13" cy="17" r="4"/><circle cx="18" cy="16" r="4.5"/><circle cx="22" cy="18" r="3.2"/></g></svg>`,
  }
  for (const [patternName, patternSvg] of Object.entries(WIDGET_PATTERN_SVGS)) {
    await sharp(Buffer.from(patternSvg))
      .resize(64, 64)
      .png()
      .toFile(path.join(nodpiDir, `trinqle_pattern_${patternName}.png`))
  }

  for (const charId of WIDGET_CHARACTER_IDS) {
    const svgPath = path.join(charactersDir, charId, 'character.svg')
    if (!fs.existsSync(svgPath)) continue
    const safeName = charId.replace(/-/g, '_')
    const svgBuf = fs.readFileSync(svgPath)
    await sharp(svgBuf)
      .resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(path.join(nodpiDir, `trinqle_char_${safeName}.png`))
  }

  const defaultCatPath = path.join(charactersDir, 'white-cat', 'character.svg')
  if (fs.existsSync(defaultCatPath)) {
    const catPng = await sharp(fs.readFileSync(defaultCatPath))
      .resize(184, 184, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
    const previewSvg = `
      <svg width="360" height="360" viewBox="0 0 360 360" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="paws" width="44" height="44" patternUnits="userSpaceOnUse">
            <g fill="rgba(236, 72, 153, 0.20)">
              <circle cx="22" cy="25" r="4"/>
              <circle cx="15" cy="17" r="1.9"/>
              <circle cx="22" cy="14" r="1.9"/>
              <circle cx="29" cy="17" r="1.9"/>
            </g>
          </pattern>
        </defs>
        <rect x="8" y="8" width="344" height="344" rx="44" fill="#fdf2f7"/>
        <rect x="8" y="8" width="344" height="344" rx="44" fill="url(#paws)"/>
        <rect x="8" y="8" width="344" height="344" rx="44" fill="none" stroke="#ee9cc1" stroke-width="5"/>
        <text x="32" y="46" font-family="sans-serif" font-size="22" font-weight="800" letter-spacing="-0.5" fill="#e0678f">Trinqle</text>
        <text x="180" y="308" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="700" fill="#3a2731">Good evening</text>
      </svg>`
    await sharp(Buffer.from(previewSvg))
      .composite([{ input: catPng, top: 72, left: 88 }])
      .png()
      .toFile(path.join(nodpiDir, 'trinqle_widget_preview.png'))
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
