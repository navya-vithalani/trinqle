import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const ortDistDir = path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist')
const outDir = path.join(rootDir, 'public', 'wasm', 'ort')

const ORT_FILES = [
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
]

function main() {
  if (!fs.existsSync(ortDistDir)) {
    throw new Error(`onnxruntime-web dist folder not found at ${ortDistDir}`)
  }
  fs.mkdirSync(outDir, { recursive: true })
  for (const filename of ORT_FILES) {
    const src = path.join(ortDistDir, filename)
    const dest = path.join(outDir, filename)
    if (!fs.existsSync(src)) {
      throw new Error(`Missing ONNX Runtime asset: ${src}`)
    }
    if (fs.existsSync(dest)) {
      const srcStat = fs.statSync(src)
      const destStat = fs.statSync(dest)
      if (srcStat.size === destStat.size && destStat.mtimeMs >= srcStat.mtimeMs) {
        continue
      }
    }
    fs.copyFileSync(src, dest)
  }
}

main()
