// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  CAMERA_SCREEN_VIDEO_MAX_SECONDS,
  CAPTURE_PHOTO_MAX_SIDE,
  getPermissionStates,
  processPickedPhotoFile,
  runStorageDiagnosticTest,
  type StorageTestFilesystemAdapter,
} from '../core/capture'
import { CameraCaptureModal } from '../ui/capture/CameraCaptureModal'
import { CaptureDiagnosticsModal } from '../ui/capture/CaptureDiagnosticsModal'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Capture Diagnostics & Transient Media', () => {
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

  it('supports CameraCaptureModal double-click selfie toggle, click photo capture, and Discard test capture', async () => {
    const createObjectURLMock = vi.fn(() => 'blob:mock-photo-url')
    const revokeObjectURLMock = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURLMock, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURLMock, configurable: true })

    const stopTrackMock = vi.fn()
    const makeStream = () =>
      ({
        getTracks: () => [{ stop: stopTrackMock }],
      }) as unknown as MediaStream

    const openStreamMock = vi.fn(async () => makeStream())
    const captureFrameMock = vi.fn(async () => ({
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
      width: 1200,
      height: 1600,
      rawBytes: 1200,
      compressedBytes: 300,
      elapsedMs: 12,
      source: 'camera' as const,
    }))
    const onPhotoCaptured = vi.fn()
    const onDiscardCapture = vi.fn()
    const onClose = vi.fn()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <CameraCaptureModal
            isOpen={true}
            onClose={onClose}
            openStreamImpl={openStreamMock}
            captureFrameImpl={captureFrameMock}
            onPhotoCaptured={onPhotoCaptured}
            onDiscardCapture={onDiscardCapture}
          />
        )
      })
      await flushUi()

      expect(CAMERA_SCREEN_VIDEO_MAX_SECONDS).toBe(30)
      expect(openStreamMock).toHaveBeenCalledWith({ facingMode: 'environment', audio: true })
      expect(container.textContent).toContain('Back camera')

      // Double-click viewfinder switches to selfie mode
      const viewfinderVideo = container.querySelector('video') as HTMLVideoElement
      const viewfinderWrap = viewfinderVideo.parentElement as HTMLDivElement
      await act(async () => {
        viewfinderWrap.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      })
      await flushUi()

      expect(openStreamMock).toHaveBeenLastCalledWith({ facingMode: 'user', audio: true })
      expect(container.textContent).toContain('Selfie mode')

      // Single click on shutter button captures a photo and shows preview + Discard test capture button
      const shutterBtn = container.querySelector(
        'button[aria-label="Capture photo or hold for video"]'
      ) as HTMLButtonElement
      await act(async () => {
        shutterBtn.click()
      })
      await flushUi()

      expect(captureFrameMock).toHaveBeenCalledTimes(1)
      expect(onPhotoCaptured).toHaveBeenCalledTimes(1)
      expect(stopTrackMock).toHaveBeenCalled()
      expect(container.querySelector('img[alt="Captured test preview"]')).not.toBeNull()

      const discardBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Discard test capture')
      ) as HTMLButtonElement
      expect(discardBtn).toBeTruthy()

      await act(async () => {
        discardBtn.click()
      })
      await flushUi()

      expect(onDiscardCapture).toHaveBeenCalledWith('photo')
      expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-photo-url')
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('supports CameraCaptureModal long-press 30s video recording with countdown and Discard test capture', async () => {
    vi.useFakeTimers()
    const createObjectURLMock = vi.fn(() => 'blob:mock-video-url')
    const revokeObjectURLMock = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURLMock, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURLMock, configurable: true })

    const makeStream = () =>
      ({
        getTracks: () => [{ stop: vi.fn() }],
        getVideoTracks: () => [{ stop: vi.fn() }],
        getAudioTracks: () => [{ stop: vi.fn() }],
      }) as unknown as MediaStream
    const openStreamMock = vi.fn(async () => makeStream())

    const stopVideoMock = vi.fn(async () => ({
      blob: new Blob([new Uint8Array([4, 5, 6])], { type: 'video/webm' }),
      mimeType: 'video/webm',
      durationMs: 1200,
      sizeBytes: 3,
      elapsedMs: 1200,
    }))
    const startVideoMock = vi.fn((stream: MediaStream, opts?: { onTick?: (rem: number, el: number) => void }) => {
      opts?.onTick?.(30, 0)
      return {
        stream,
        stop: stopVideoMock,
        cancel: vi.fn(),
      }
    })
    const onVideoCaptured = vi.fn()
    const onDiscardCapture = vi.fn()
    const onClose = vi.fn()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <CameraCaptureModal
            isOpen={true}
            onClose={onClose}
            openStreamImpl={openStreamMock}
            startVideoImpl={startVideoMock}
            onVideoCaptured={onVideoCaptured}
            onDiscardCapture={onDiscardCapture}
          />
        )
      })
      await act(async () => {
        await Promise.resolve()
      })

      const shutterBtn = container.querySelector(
        'button[aria-label="Capture photo or hold for video"]'
      ) as HTMLButtonElement

      await act(async () => {
        shutterBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }))
        vi.advanceTimersByTime(420)
        await Promise.resolve()
      })

      expect(startVideoMock).toHaveBeenCalledTimes(1)
      expect(container.textContent).toContain('REC 30s')

      // Mid-recording camera flip switches active camera stream without cancelling recording
      const flipBtn = container.querySelector('button[data-icon-id="camera_flip"]') as HTMLButtonElement
      expect(flipBtn.disabled).toBe(false)
      await act(async () => {
        flipBtn.click()
        await Promise.resolve()
      })
      expect(openStreamMock).toHaveBeenLastCalledWith({ facingMode: 'user', audio: false })
      expect(stopVideoMock).not.toHaveBeenCalled()

      await act(async () => {
        shutterBtn.dispatchEvent(new Event('pointerup', { bubbles: true }))
        await Promise.resolve()
      })

      expect(stopVideoMock).toHaveBeenCalledTimes(1)
      expect(onVideoCaptured).toHaveBeenCalledTimes(1)

      const discardBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Discard test capture')
      ) as HTMLButtonElement
      expect(discardBtn).toBeTruthy()

      await act(async () => {
        discardBtn.click()
      })
      expect(onDiscardCapture).toHaveBeenCalledWith('video')
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
