export const WHISPER_MODEL_ID = 'onnx-community/whisper-base.en'

export interface WhisperEnvLike {
  allowLocalModels: boolean
  allowRemoteModels: boolean
  useBrowserCache: boolean
  useWasmCache: boolean
  backends?: {
    onnx?: {
      wasm?: {
        numThreads?: number
        proxy?: boolean
        wasmPaths?:
          | string
          | {
              mjs?: string | URL
              wasm?: string | URL
            }
      }
    }
  }
}

/**
 * Configures Transformers.js env flags cleanly for either online download
 * or strictly cached offline inference, while keeping useWasmCache disabled
 * so onnxruntime-web loads same-origin /wasm/ort/ modules directly instead of
 * dynamic blob: imports blocked by strict script-src CSP headers.
 */
export function configureWhisperEnv(
  envObj: WhisperEnvLike,
  origin: string,
  localFilesOnly: boolean
): void {
  const wasmBase = origin ? `${origin}/wasm/ort/` : '/wasm/ort/'

  envObj.allowLocalModels = localFilesOnly
  envObj.allowRemoteModels = !localFilesOnly
  envObj.useBrowserCache = true
  envObj.useWasmCache = false

  if (envObj.backends?.onnx?.wasm) {
    envObj.backends.onnx.wasm.numThreads = 1
    envObj.backends.onnx.wasm.proxy = false
    envObj.backends.onnx.wasm.wasmPaths = {
      mjs: `${wasmBase}ort-wasm-simd-threaded.mjs`,
      wasm: `${wasmBase}ort-wasm-simd-threaded.wasm`,
    }
  }
}
