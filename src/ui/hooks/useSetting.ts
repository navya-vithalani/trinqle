import { useState, useEffect, useCallback, useRef } from 'react'
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  saveAppSetting,
  subscribeSettings,
  type AppSettings,
} from '../../core/settings'

type SettingUpdater<T> = T | ((prev: T) => T)

/**
 * Typed reactive hook for reading and updating an AppSettings key in IndexedDB.
 * Supports functional updaters so rapid sequential toggles never read stale closures.
 */
export function useSetting<K extends keyof AppSettings>(
  key: K
): [AppSettings[K], (value: SettingUpdater<AppSettings[K]>) => Promise<void>, boolean] {
  const [value, setValue] = useState<AppSettings[K]>(DEFAULT_APP_SETTINGS[key])
  const valueRef = useRef<AppSettings[K]>(DEFAULT_APP_SETTINGS[key])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    const refresh = () => {
      loadAppSettings()
        .then((settings) => {
          if (active) {
            valueRef.current = settings[key]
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
    async (next: SettingUpdater<AppSettings[K]>) => {
      const resolved =
        typeof next === 'function'
          ? (next as (prev: AppSettings[K]) => AppSettings[K])(valueRef.current)
          : next
      valueRef.current = resolved
      setValue(resolved)
      await saveAppSetting(key, resolved)
    },
    [key]
  )

  return [value, update, loaded]
}
