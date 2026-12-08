/// <reference lib="webworker" />
import {
  precacheAndRoute,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

// Clean up old precaches
cleanupOutdatedCaches()

// Precache static assets injected by VitePWA / Workbox
precacheAndRoute(self.__WB_MANIFEST || [])

// Serve app shell for offline navigation with query params (/?action=period, /?tab=..., /?date=...)
try {
  registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))
} catch {
  // Ignored during unit/SSR imports without precache manifest
}

// Message handler for service worker updates (skip waiting)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})
