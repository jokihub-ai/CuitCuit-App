'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { MessageCircle, X } from 'lucide-react'
import {
  getLatestIncomingMessageAlert,
  type IncomingMessageAlert,
} from '@/app/actions/notifications'
import {
  playMessageChime,
  showSystemNotification,
  unlockAudioAlerts,
} from '@/lib/sound-alerts'

export function MessageAlertListener() {
  const router = useRouter()
  const [toast, setToast] = useState<IncomingMessageAlert | null>(null)
  const lastSeenIdRef = useRef<string | null>(null)
  const initializedRef = useRef(false)
  const inFlightRef = useRef(false)
  const hideTimerRef = useRef<number | null>(null)

  useEffect(() => {
    unlockAudioAlerts()

    let active = true
    const poll = async () => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      try {
        const latest = await getLatestIncomingMessageAlert()
        if (!active || !latest) return

        // Baseline on initial load so historical messages do not trigger sound
        if (!initializedRef.current) {
          initializedRef.current = true
          lastSeenIdRef.current = latest.id
          return
        }

        if (latest.id !== lastSeenIdRef.current) {
          lastSeenIdRef.current = latest.id
          playMessageChime()

          if (document.hidden) {
            showSystemNotification(latest.senderName, latest.body, '/')
          }

          setToast(latest)
          if (hideTimerRef.current !== null) {
            window.clearTimeout(hideTimerRef.current)
          }
          hideTimerRef.current = window.setTimeout(() => {
            setToast(null)
          }, 5000)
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
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current)
      }
    }
  }, [])

  if (!toast) return null

  return (
    <div
      className="hc-msg-toast"
      role="status"
      aria-live="polite"
      onClick={() => {
        setToast(null)
        router.push('/')
      }}
    >
      <span className="hc-msg-toast-icon">
        <MessageCircle size={18} />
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
          setToast(null)
        }}
      >
        <X size={15} />
      </button>
    </div>
  )
}
