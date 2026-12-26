import React, { useState, useEffect } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import { isNativePlatform } from '../../core/native/platform'

export const PWAUpdateBanner: React.FC = () => {
  const [needRefresh, setNeedRefresh] = useState(false)
  const [updateFunction, setUpdateFunction] = useState<(() => Promise<void>) | null>(null)

  useEffect(() => {
    if (isNativePlatform() || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return
    }

    let updateIntervalId: number | undefined
    let onVisChange: (() => void) | undefined

    // Dynamic import to prevent crash if virtual module is unavailable in dev/test
    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        const updateSW = registerSW({
          onRegisteredSW(_swUrl, registration) {
            if (!registration) return
            updateIntervalId = window.setInterval(() => {
              void registration.update().catch(() => {})
            }, 30 * 60 * 1000)
            onVisChange = () => {
              if (document.visibilityState === 'visible') {
                void registration.update().catch(() => {})
              }
            }
            document.addEventListener('visibilitychange', onVisChange)
          },
          onNeedRefresh() {
            setNeedRefresh(true)
          },
          onOfflineReady() {
            // Service worker ready
          },
        })
        setUpdateFunction(() => async () => {
          await updateSW(true)
        })
      })
      .catch(() => {
        // PWA virtual module not present in dev mode
      })

    return () => {
      if (updateIntervalId !== undefined) window.clearInterval(updateIntervalId)
      if (onVisChange) document.removeEventListener('visibilitychange', onVisChange)
    }
  }, [])

  if (!needRefresh) return null

  return (
    <div className="sticky top-0 z-50 bg-[var(--color-accent)] text-[var(--color-on-accent,white)] px-4 py-2.5 flex items-center justify-between shadow-md text-xs font-semibold animate-bounce-in">
      <div className="flex items-center space-x-2">
        <Sparkles size={16} className="animate-spin" />
        <span>New deployment available!</span>
      </div>
      <button
        type="button"
        onClick={() => updateFunction && updateFunction()}
        className="flex items-center space-x-1.5 px-3 py-1 bg-[var(--color-surface)] text-[var(--color-ink)] rounded-full text-[11px] font-bold active:scale-95 shadow-xs"
      >
        <RefreshCw size={12} className="text-[var(--color-accent)]" />
        <span>Reload app</span>
      </button>
    </div>
  )
}
