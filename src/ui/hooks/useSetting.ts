import { useState, useEffect, useCallback } from 'react'
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  saveAppSetting,
  subscribeSettings,
  type AppSettings,
} from '../../core/settings'

/**
 * Typed reactive hook for reading and updating an AppSettings key in IndexedDB.
 */
export function useSetting<K extends keyof AppSettings>(
  key: K
): [AppSettings[K], (value: AppSettings[K]) => Promise<void>, boolean] {
  const [value, setValue] = useState<AppSettings[K]>(DEFAULT_APP_SETTINGS[key])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    const refresh = () => {
      loadAppSettings()
        .then((settings) => {
          if (active) {
            setValue(settings[key])
            setLoaded(true)
          }
        })
        .catch(() => {
          if (active) setLoaded(true)
        })
    }

    refresh()
    const unsubscribe = subscribeSettings(refresh)
    return () => {
      active = false
      unsubscribe()
    }
  }, [key])

  const update = useCallback(
    async (next: AppSettings[K]) => {
      setValue(next)
      await saveAppSetting(key, next)
    },
    [key]
  )

  return [value, update, loaded]
}
