// Cheeto muncher service worker: shows push notifications and opens the site when you tap one.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Cheeto muncher'

  event.waitUntil(
    (async () => {
      // If you are looking at the site right now, the in-app "ding" is enough.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const watching = windows.some((c) => c.visibilityState === 'visible' && c.focused)
      if (watching && data.tag !== 'test') return
      await self.registration.showNotification(title, {
        body: data.body || '',
        icon: '/icon-192.png',
        tag: data.tag || 'message', // a new message in the same chat replaces the old banner
        renotify: true,
        data: { url: data.url || '/' },
      })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of windows) {
        if ('focus' in w) return w.focus()
      }
      return self.clients.openWindow(url)
    })(),
  )
})
