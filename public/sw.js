self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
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
