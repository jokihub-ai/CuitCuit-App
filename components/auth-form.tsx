'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { ArrowRight, MessageCircle } from 'lucide-react'

export function AuthForm() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function signInWithGoogle() {
    setBusy(true)
    setError('')
    try {
      const result = await authClient.signIn.social({ provider: 'google', callbackURL: '/' })
      if (result.error) setError('Google belum dapat digunakan. Periksa konfigurasi OAuth dan coba lagi.')
    } catch {
      setError('Google belum dapat digunakan. Periksa konfigurasi OAuth dan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-brand"><span className="brand-mark"><MessageCircle size={19} strokeWidth={2.4} /></span><span>halo<span className="brand-chat">chat</span></span></div>
      <section className="auth-card" aria-labelledby="auth-title">
        <span className="auth-kicker">RUANG KECIL, CERITA BESAR</span>
        <h1 id="auth-title">Selamat datang di HaloChat.</h1>
        <p className="auth-description">Masuk atau buat akun baru dengan Google.</p>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="google-submit" type="button" onClick={() => void signInWithGoogle()} disabled={busy}><GoogleMark />{busy ? 'Menghubungkan…' : 'Lanjutkan dengan Google'}<ArrowRight size={16} /></button>
      </section>
      <p className="auth-footnote">Masuk dengan aman, tetap dekat.</p>
    </main>
  )
}

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.28-1.93-6.14-4.53H2.17v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.86 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.36-2.11V7.05H2.17A11 11 0 0 0 1 12c0 1.78.43 3.46 1.17 4.95l3.69-2.84Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.83 6.05l3.69 2.84c.86-2.6 3.28-4.53 6.14-4.53Z"/></svg>
  }
