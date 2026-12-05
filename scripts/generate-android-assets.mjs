import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const logoSvgPath = path.join(rootDir, 'public', 'icons', 'logo.svg')
const badgeSvgPath = path.join(rootDir, 'public', 'icons', 'badge.svg')
const assetsDir = path.join(rootDir, 'assets')

function extractBackgroundFill(svgContent, fallback = '#c9b3f5') {
  const match = svgContent.match(/<rect\b[^>]*\bfill=(?:'|")([^'"]+)(?:'|")[^>]*>/i)
  if (match && match[1] && match[1].toLowerCase() !== 'none') {
    return { color: match[1], fullRectMatch: match[0] }
  }
  return { color: fallback, fullRectMatch: null }
}

async function main() {
  if (!fs.existsSync(logoSvgPath)) {
    throw new Error(`Missing main logo SVG at ${logoSvgPath}`)
  }

  fs.mkdirSync(assetsDir, { recursive: true })

  const logoSvg = fs.readFileSync(logoSvgPath, 'utf8')
  const { color: bgColor, fullRectMatch } = extractBackgroundFill(logoSvg)

  // 1. Full icon (1024x1024)
  await sharp(Buffer.from(logoSvg))
    .resize(1024, 1024)
    .png()
    .toFile(path.join(assetsDir, 'icon-only.png'))

  // 2. Adaptive icon solid background (1024x1024)
  await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: bgColor },
  })
    .png()
    .toFile(path.join(assetsDir, 'icon-background.png'))

  // 3. Adaptive icon foreground (transparent bg, artwork inside Android safe zone)
  const fgSvg = fullRectMatch ? logoSvg.replace(fullRectMatch, '') : logoSvg
  const fgPng = await sharp(Buffer.from(fgSvg)).resize(780, 780).png().toBuffer()
  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: fgPng, gravity: 'center' }])
    .png()
    .toFile(path.join(assetsDir, 'icon-foreground.png'))

  // 4. Light & dark splash screen sources (2732x2732)
  const splashLogo = await sharp(Buffer.from(logoSvg)).resize(520, 520).png().toBuffer()
  await sharp({
    create: { width: 2732, height: 2732, channels: 4, background: '#fff3f6' },
  })
    .composite([{ input: splashLogo, gravity: 'center' }])
    .png()
    .toFile(path.join(assetsDir, 'splash.png'))

  await sharp({
    create: { width: 2732, height: 2732, channels: 4, background: '#261b21' },
  })
    .composite([{ input: splashLogo, gravity: 'center' }])
    .png()
    .toFile(path.join(assetsDir, 'splash-dark.png'))

  // 5. Monochrome Android notification small icon (ic_stat_trinqle.png)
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
      const outDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res', dir)
      if (fs.existsSync(path.join(rootDir, 'android'))) {
        fs.mkdirSync(outDir, { recursive: true })
        await sharp(badgeSvg).resize(size, size).png().toFile(path.join(outDir, 'ic_stat_trinqle.png'))
      }
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
