const SOFT_SPHERE_THEMES = new Set([
  'cutesy-light',
  'cutesy-dark',
  'clay-light',
  'clay-dark',
  'paper-journal',
])

/**
 * Returns the app-icon tile corner radius class for Jars and Trinkets
 * (circular in soft/clay/journal themes, rounded-square in crisp themes).
 */
export function getAppIconShapeClass(themeId: string): 'rounded-full' | 'rounded-2xl' {
  return SOFT_SPHERE_THEMES.has(themeId) ? 'rounded-full' : 'rounded-2xl'
}
