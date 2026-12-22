'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { MessageCircle, Send, VolumeX, X } from 'lucide-react'
import {
  getLatestIncomingMessageAlert,
  type IncomingMessageAlert,
} from '@/app/actions/notifications'
import {
  playChirpReceiveSound,
  registerNotificationServiceWorker,
  showSystemNotification,
  unlockAudioAlerts,
} from '@/lib/sound-alerts'

export function MessageAlertListener() {
  const router = useRouter()
  const [toast, setToast] = useState<IncomingMessageAlert | null>(null)
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [busy, setBusy] = useState(false)
  const lastSeenIdRef = useRef<string | null>(null)
  const initializedRef = useRef(false)
  const inFlightRef = useRef(false)
  const hideTimerRef = useRef<number | null>(null)

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }

  const scheduleHide = (delay = 6000) => {
    clearHideTimer()
    hideTimerRef.current = window.setTimeout(() => {
      setToast(null)
      setReplyOpen(false)
      setReplyText('')
    }, delay)
  }

  useEffect(() => {
    unlockAudioAlerts()
    void registerNotificationServiceWorker()

    let active = true
    const poll = async () => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      try {
        // Only direct 1-on-1 chat messages (excludes groups & pages)
        const latest = await getLatestIncomingMessageAlert()
        if (!active || !latest) return

        if (!initializedRef.current) {
          initializedRef.current = true
          lastSeenIdRef.current = latest.id
          return
        }

        if (latest.id !== lastSeenIdRef.current) {
          lastSeenIdRef.current = latest.id

          if (document.hidden) {
            void showSystemNotification({
              title: latest.senderName,
              body: latest.body,
              conversationId: latest.conversationId,
              url: `/?chat=${encodeURIComponent(latest.conversationId)}`,
            })
          } else {
            // In-app direct message: play bird chirp ("cuitan")
            playChirpReceiveSound()
          }

          setToast(latest)
          setReplyOpen(false)
          setReplyText('')
          scheduleHide(7000)
        }
      } catch {
        // Ignore when signed out or transient error
      } finally {
        inFlightRef.current = false
      }
    }

    void poll()
    const timer = window.setInterval(() => void poll(), 3000)
    return () => {
      active = false
      window.clearInterval(timer)
      clearHideTimer()
    }
  }, [])

  async function runAction(action: 'mark-read' | 'mute' | 'reply', body?: string) {
    if (!toast || busy) return
    setBusy(true)
    try {
      await fetch('/api/notifications/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, conversationId: toast.conversationId, body }),
      })
      clearHideTimer()
      setToast(null)
      setReplyOpen(false)
      setReplyText('')
    } catch {
      // Ignore transient error
    } finally {
      setBusy(false)
    }
  }

  function handleReplySubmit(e: FormEvent) {
    e.preventDefault()
    if (!replyText.trim()) return
    void runAction('reply', replyText.trim())
  }

  if (!toast) return null

  return (
    <div
      className="hc-msg-toast hc-msg-toast-rich"
      role="status"
      aria-live="polite"
      onClick={() => {
        if (replyOpen) return
        clearHideTimer()
        setToast(null)
        router.push(`/?chat=${encodeURIComponent(toast.conversationId)}`)
      }}
    >
      <div className="hc-msg-toast-top">
        <span className="hc-msg-toast-icon" style={{ overflow: 'hidden', padding: 0, background: 'transparent' }}>
          <img
            src="/icon-192x192.png"
            alt="Cuit Cuit"
            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
          />
        </span>
        <div className="hc-msg-toast-copy">
          <strong>{toast.senderName}</strong>
          <span>{toast.body}</span>
        </div>
        <button
          type="button"
          className="hc-msg-toast-close"
          aria-label="Tutup notifikasi"
          onClick={(e) => {
            e.stopPropagation()
            clearHideTimer()
            setToast(null)
            setReplyOpen(false)
            setReplyText('')
          }}
        >
          <X size={15} />
        </button>
      </div>

      {replyOpen ? (
        <form
          className="hc-msg-toast-reply"
          onSubmit={handleReplySubmit}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Balas"
            autoFocus
            maxLength={4000}
          />
          <button type="submit" disabled={busy || !replyText.trim()} aria-label="Kirim balasan">
            <Send size={14} />
          </button>
        </form>
      ) : (
        <div className="hc-msg-toast-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              clearHideTimer()
              setReplyOpen(true)
            }}
          >
            Balas
          </button>
          <button type="button" disabled={busy} onClick={() => void runAction('mark-read')}>
            Tandai sudah dibaca
          </button>
          <button type="button" disabled={busy} onClick={() => void runAction('mute')}>
            <VolumeX size={12} /> Senyapkan
          </button>
        </div>
      )}
    </div>
  )
}
