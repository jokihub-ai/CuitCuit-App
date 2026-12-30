const CACHE_NAME = 'cuitcuit-offline-v1'
const OFFLINE_SHELL = ['/', '/calls', '/groups', '/community', '/manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_SHELL).catch(() => undefined)),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Network-first with cache fallback for HTML navigations & assets
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && (req.mode === 'navigate' || url.pathname.startsWith('/_next/static/') || url.pathname.endsWith('.png') || url.pathname.endsWith('.css') || url.pathname.endsWith('.js'))) {
          const clone = res.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => undefined)
        }
        return res
      })
      .catch(async () => {
        const cached = await caches.match(req)
        if (cached) return cached
        if (req.mode === 'navigate') {
          const fallback = (await caches.match('/')) || (await caches.match('/community'))
          if (fallback) return fallback
        }
        return new Response('Offline — buka kembali saat internet terhubung.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }),
  )
})

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification
  const data = notification.data || {}
  const conversationId = data.conversationId || ''
  const targetUrl = data.url || '/'
  const action = event.action || ''

  notification.close()

  if (action === 'mark-read' && conversationId) {
    event.waitUntil(
      fetch('/api/notifications/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'mark-read', conversationId }),
      }).catch(() => undefined),
    )
    return
  }

  if (action === 'mute' && conversationId) {
    event.waitUntil(
      fetch('/api/notifications/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'mute', conversationId }),
      }).catch(() => undefined),
    )
    return
  }

  if (action === 'reply' && conversationId) {
    const replyText = (event.reply || '').trim()
    if (replyText) {
      event.waitUntil(
        fetch('/api/notifications/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ action: 'reply', conversationId, body: replyText }),
        }).catch(() => undefined),
      )
      return
    }
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client) {
            return client.navigate(targetUrl).catch(() => undefined)
          }
          return undefined
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
