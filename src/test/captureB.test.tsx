// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  CAPTURE_PHOTO_MAX_SIDE,
  getPermissionStates,
  processPickedPhotoFile,
  runStorageDiagnosticTest,
  type StorageTestFilesystemAdapter,
} from '../core/capture'
import { CaptureDiagnosticsModal } from '../ui/capture/CaptureDiagnosticsModal'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('v2.2 Section B: Capture Diagnostics & Transient Media', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('runs native write/read/delete storage diagnostic and reports navigator.storage.estimate()', async () => {
    const store = new Map<string, string>()
    const fsAdapter: StorageTestFilesystemAdapter = {
      async writeText(path, data) {
        store.set(path, data)
      },
      async readText(path) {
        return store.get(path) ?? ''
      },
      async deleteFile(path) {
        store.delete(path)
      },
    }

    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: vi.fn(async () => ({ usage: 2048, quota: 1_048_576 })),
        persisted: vi.fn(async () => true),
      },
      configurable: true,
    })

    const res = await runStorageDiagnosticTest({ fsAdapter, forceNative: true })
    expect(res.nativeFilesystemTested).toBe(true)
    expect(res.nativeWriteReadDeleteOk).toBe(true)
    expect(res.usageBytes).toBe(2048)
    expect(res.quotaBytes).toBe(1_048_576)
    expect(res.persisted).toBe(true)
    expect(store.size).toBe(0) // cleaned up temp file
  })

  it('processes picked photos using 1600px transient compression and queries permission states', async () => {
    expect(CAPTURE_PHOTO_MAX_SIDE).toBe(1600)
    const sampleBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' })
    const compressMock = vi.fn(async (b: File | Blob, maxDim?: number, q?: number) => ({
      dataUrl: 'data:image/jpeg;base64,abc',
      blob: b,
      width: 1600,
      height: 1200,
      sizeBytes: 2,
      _args: [maxDim, q],
    }))
    const res = await processPickedPhotoFile(
      sampleBlob,
      'gallery',
      undefined,
      undefined,
      compressMock
    )
    expect(compressMock).toHaveBeenCalledWith(sampleBlob, 1600, 0.85)
    expect(res.source).toBe('gallery')
    expect(res.rawBytes).toBe(4)
    expect(res.compressedBytes).toBe(2)
    expect(res.width).toBe(1600)
    expect(res.height).toBe(1200)

    const perms = await getPermissionStates()
    expect(['granted', 'prompt', 'denied', 'unsupported', 'unknown']).toContain(perms.microphone)
    expect(['granted', 'prompt', 'denied', 'unsupported', 'unknown']).toContain(perms.camera)
  })

  it('renders CaptureDiagnosticsModal, runs storage check, and copies plain-text report', async () => {
    const writeTextMock = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onClose = vi.fn()

    try {
      await act(async () => {
        root.render(<CaptureDiagnosticsModal isOpen={true} onClose={onClose} />)
      })
      await flushUi()

      expect(container.textContent).toContain('Check voice and capture')

      const storageBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Run storage test')
      ) as HTMLButtonElement
      await act(async () => {
        storageBtn.click()
      })
      await flushUi()

      const copyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Copy report')
      ) as HTMLButtonElement
      await act(async () => {
        copyBtn.click()
      })
      await flushUi()

      expect(writeTextMock).toHaveBeenCalledTimes(1)
      const reportText = (writeTextMock.mock.calls[0] as unknown as [string])[0]
      expect(reportText).toContain('Trinqle Voice & Capture Diagnostics')
      expect(reportText).toContain('Storage:')

      const closeBtn = container.querySelector('button[data-icon-id="modal_close"]') as HTMLButtonElement
      await act(async () => {
        closeBtn.click()
      })
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
