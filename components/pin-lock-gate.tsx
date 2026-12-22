'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Lock, LogOut } from 'lucide-react'
import { getSecurityPinStatus, verifySecurityPin } from '@/app/actions/security'
import { authClient } from '@/lib/auth-client'

const AUTH_PATHS = new Set(['/sign-in', '/sign-up', '/forgot-password', '/reset-password'])

function verifiedKey(userId: string) {
  return `hc_pin_verified_${userId}`
}

export function PinLockGate() {
  const pathname = usePathname()
  const router = useRouter()
  const [locked, setLocked] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (pathname && AUTH_PATHS.has(pathname)) {
      setLocked(false)
      return
    }
    let active = true
    void (async () => {
      try {
        const status = await getSecurityPinStatus()
        if (!active || !status) return
        setUserId(status.userId)
        if (!status.hasPin || !status.requireOnLogin) {
          setLocked(false)
          return
        }
        const alreadyVerified = window.sessionStorage.getItem(verifiedKey(status.userId)) === '1'
        setLocked(!alreadyVerified)
      } catch {
        // Biarkan terbuka bila gagal memuat status agar pengguna tidak terkunci akibat error jaringan
      }
    })()
    return () => {
      active = false
    }
  }, [pathname])

  async function handleUnlock(e: FormEvent) {
    e.preventDefault()
    if (!userId) return
    setChecking(true)
    setError('')
    try {
      const res = await verifySecurityPin(pin)
      if (!res.ok) {
        setError(res.error || 'PIN keamanan salah.')
        return
      }
      window.sessionStorage.setItem(verifiedKey(userId), '1')
      setPin('')
      setLocked(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memverifikasi PIN.')
    } finally {
      setChecking(false)
    }
  }

  async function handleSignOut() {
    if (userId) {
      window.sessionStorage.removeItem(verifiedKey(userId))
    }
    await authClient.signOut()
    setLocked(false)
    router.push('/sign-in')
    router.refresh()
  }

  if (!locked) return null

  return (
    <div
      className="hc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Verifikasi PIN Keamanan"
      style={{ zIndex: 10000, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(6px)' }}
    >
      <div
        className="hc-card"
        style={{
          width: '100%',
          maxWidth: 380,
          padding: 24,
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <img
            src="/icon-192x192.png"
            alt="Cuit Cuit"
            style={{ width: 56, height: 56, borderRadius: 16, objectFit: 'cover' }}
          />
        </div>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Lock size={18} /> Verifikasi PIN
          </h2>
          <p className="hc-muted" style={{ marginTop: 6, fontSize: 13 }}>
            Masukkan PIN keamanan 6 digit Anda untuk melanjutkan sesi login baru ini.
          </p>
        </div>

        <form onSubmit={(e) => void handleUnlock(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            placeholder="••••••"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            style={{
              textAlign: 'center',
              fontSize: 24,
              letterSpacing: '0.45em',
              fontWeight: 700,
              padding: '12px 14px',
            }}
            required
          />
          {error && (
            <div style={{ fontSize: 13, color: '#b91c1c', background: '#fee2e2', border: '1px solid #fecaca', borderRadius: 10, padding: '8px 10px' }}>
              {error}
            </div>
          )}
          <button
            type="submit"
            className="hc-btn-primary"
            disabled={checking || pin.length !== 6}
            style={{ justifyContent: 'center' }}
          >
            {checking ? 'Memverifikasi…' : 'Buka Kunci'}
          </button>
        </form>

        <button
          type="button"
          className="hc-btn-small"
          onClick={() => void handleSignOut()}
          style={{ alignSelf: 'center', display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <LogOut size={14} /> Keluar dari Akun
        </button>
      </div>
    </div>
  )
}
