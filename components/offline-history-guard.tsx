'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { WifiOff, RefreshCw } from 'lucide-react'

const LAST_ROUTE_KEY = 'cuitcuit_last_route_v1'
const HISTORY_LOG_KEY = 'cuitcuit_session_history_v1'

type HistoryEntry = {
  path: string
  at: string
}

const SKIP_ROUTES = new Set(['/sign-in', '/sign-up', '/forgot-password', '/reset-password'])

export function saveSessionRoute(path: string) {
  if (typeof window === 'undefined' || !path || SKIP_ROUTES.has(path)) return
  try {
    window.localStorage.setItem(LAST_ROUTE_KEY, path)
    const raw = window.localStorage.getItem(HISTORY_LOG_KEY)
    const list: HistoryEntry[] = raw ? (JSON.parse(raw) as HistoryEntry[]) : []
    const next = [{ path, at: new Date().toISOString() }, ...list.filter((e) => e.path !== path)].slice(0, 20)
    window.localStorage.setItem(HISTORY_LOG_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota errors
  }
}

export function getLastSessionRoute(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(LAST_ROUTE_KEY)
  } catch {
    return null
  }
}

export function OfflineHistoryGuard() {
  const pathname = usePathname()
  const router = useRouter()
  const [offline, setOffline] = useState(false)
  const [restoredFrom, setRestoredFrom] = useState<string | null>(null)

  // Save current route to local history when online
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (pathname && !SKIP_ROUTES.has(pathname)) {
      saveSessionRoute(pathname)
    }
  }, [pathname])

  // Register Service Worker & detect offline status
  useEffect(() => {
    if (typeof window === 'undefined') return

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    }

    const updateStatus = () => {
      const isOff = !navigator.onLine
      setOffline(isOff)
      if (isOff) {
        const last = getLastSessionRoute()
        if (last && last !== pathname && SKIP_ROUTES.has(pathname)) {
          setRestoredFrom(last)
          router.replace(last)
        }
      } else {
        setRestoredFrom(null)
      }
    }

    updateStatus()
    window.addEventListener('offline', updateStatus)
    window.addEventListener('online', updateStatus)
    return () => {
      window.removeEventListener('offline', updateStatus)
      window.removeEventListener('online', updateStatus)
    }
  }, [pathname, router])

  // Prevent text selection, copy, cut, and right-click context menu on non-editable text
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false
      const tag = target.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
    }
    const onCopyBlock = (e: Event) => {
      if (!isEditable(e.target)) e.preventDefault()
    }
    document.addEventListener('copy', onCopyBlock)
    document.addEventListener('cut', onCopyBlock)
    document.addEventListener('selectstart', onCopyBlock)
    document.addEventListener('contextmenu', onCopyBlock)
    return () => {
      document.removeEventListener('copy', onCopyBlock)
      document.removeEventListener('cut', onCopyBlock)
      document.removeEventListener('selectstart', onCopyBlock)
      document.removeEventListener('contextmenu', onCopyBlock)
    }
  }, [])

  if (!offline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: 10,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9950,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 14px',
        borderRadius: 999,
        background: 'rgba(15, 29, 46, 0.92)',
        color: '#ffffff',
        fontSize: 12,
        fontWeight: 600,
        boxShadow: '0 10px 28px rgba(2, 6, 23, 0.28)',
        backdropFilter: 'blur(12px)',
        maxWidth: 'calc(100vw - 24px)',
      }}
    >
      <WifiOff size={14} style={{ color: '#7dd3fc', flexShrink: 0 }} />
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {restoredFrom
          ? `Offline · Menampilkan riwayat sesi terakhir`
          : 'Mode offline · Menampilkan data tersimpan lokal'}
      </span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        aria-label="Coba sambungkan ulang"
        style={{
          border: 0,
          background: 'rgba(255,255,255,0.16)',
          color: '#fff',
          borderRadius: 999,
          width: 24,
          height: 24,
          display: 'grid',
          placeItems: 'center',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <RefreshCw size={12} />
      </button>
    </div>
  )
}
