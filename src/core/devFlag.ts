/**
 * Developer tools visibility gate (1E):
 * Shown during Vite dev mode (`import.meta.env.DEV`) or when explicitly enabled
 * via `localStorage.setItem('trinqle_dev_mode', '1')`.
 */
export function isDevToolsEnabled(): boolean {
  try {
    const env = (import.meta as unknown as { env?: { DEV?: boolean } })?.env
    if (env?.DEV) return true
  } catch {
    // Ignore env errors outside Vite
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage?.getItem('trinqle_dev_mode') === '1') {
      return true
    }
  } catch {
    // Ignore storage access errors
  }
  return false
}

/**
 * Toggles the persistent `trinqle_dev_mode` localStorage flag used to reveal
 * developer/sandbox tools in production builds (e.g. release Android APKs).
 */
export function toggleDevToolsMode(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false
  try {
    const currentlySet = window.localStorage.getItem('trinqle_dev_mode') === '1'
    if (currentlySet) {
      window.localStorage.removeItem('trinqle_dev_mode')
    } else {
      window.localStorage.setItem('trinqle_dev_mode', '1')
    }
    return isDevToolsEnabled()
  } catch {
    return isDevToolsEnabled()
  }
}
