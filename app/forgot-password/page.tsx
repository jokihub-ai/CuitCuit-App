'use client'

import Link from 'next/link'
import { type FormEvent, useState } from 'react'
import { ArrowLeft, ArrowRight, MailCheck } from 'lucide-react'
import { authClient } from '@/lib/auth-client'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSent(false)

    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Masukkan alamat email yang valid.')
      return
    }

    setBusy(true)
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const redirectTo = origin ? `${origin}/reset-password` : '/reset-password'

      const clientAny = authClient as unknown as {
        requestPasswordReset?: (opts: { email: string; redirectTo: string }) => Promise<{ error?: { message?: string } | null }>
        forgetPassword?: (opts: { email: string; redirectTo: string }) => Promise<{ error?: { message?: string } | null }>
      }

      const fn = clientAny.requestPasswordReset ?? clientAny.forgetPassword
      if (fn) {
        const res = await fn({ email: trimmedEmail, redirectTo })
        if (res?.error) {
          setError(res.error.message || 'Gagal mengirim tautan reset kata sandi.')
          return
        }
      } else {
        const res = await fetch('/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmedEmail, redirectTo }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => null)
          setError(data?.message || 'Gagal mengirim tautan reset kata sandi.')
          return
        }
      }

      setSent(true)
    } catch {
      setError('Terjadi kesalahan saat mengirim permintaan reset kata sandi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-brand">
        <span className="brand-mark" style={{ background: 'transparent', overflow: 'visible', padding: 0, boxShadow: 'none' }}>
          <img src="/celoteh-logo.png" alt="Cuit Cuit" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </span>
        <span>
          cuit<span className="brand-chat"> cuit</span>
        </span>
      </div>

      <section className="auth-card" aria-labelledby="forgot-title">
        <span className="auth-kicker">PEMULIHAN AKUN</span>
        <h1 id="forgot-title">Lupa Kata Sandi</h1>
        <p className="auth-description">
          Masukkan email akun Anda. Kami akan mengirimkan tautan untuk mengatur ulang kata sandi Anda.
        </p>

        {sent ? (
          <div
            role="status"
            style={{
              background: '#dcfce7',
              color: '#166534',
              border: '1px solid #86efac',
              borderRadius: 12,
              padding: '14px 16px',
              display: 'flex',
              gap: 10,
              alignItems: 'flex-start',
              marginBottom: 16,
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            <MailCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Tautan reset telah dikirim!</strong>
              <p style={{ margin: '4px 0 0' }}>
                Jika email <strong>{email.trim().toLowerCase()}</strong> terdaftar, silakan periksa kotak masuk atau folder spam Anda untuk mengatur ulang kata sandi.
              </p>
            </div>
          </div>
        ) : (
          <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
            <label className="form-field" htmlFor="forgot-email">
              Email terdaftar
              <input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                required
              />
            </label>

            {error && (
              <p role="alert" className="auth-error">
                {error}
              </p>
            )}

            <button className="auth-submit" type="submit" disabled={busy}>
              {busy ? 'Mengirim…' : 'Kirim Tautan Reset'}
              <ArrowRight size={16} />
            </button>
          </form>
        )}

        <p className="auth-switch" style={{ marginTop: 18 }}>
          <Link href="/sign-in" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <ArrowLeft size={14} /> Kembali ke halaman masuk
          </Link>
        </p>
      </section>
      <p className="auth-footnote">Masuk dengan aman, tetap dekat.</p>
    </main>
  )
}
