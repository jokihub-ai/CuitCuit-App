'use client'

import Link from 'next/link'
import { type FormEvent, Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'

function ResetPasswordFormInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const tokenError = searchParams.get('error') ?? ''

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    if (!token) {
      setError('Token reset kata sandi tidak ditemukan atau sudah kedaluwarsa.')
      return
    }
    if (newPassword.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.')
      return
    }

    setBusy(true)
    try {
      const res = await authClient.resetPassword({
        newPassword,
        token,
      })
      if (res?.error) {
        setError(res.error.message || 'Gagal mengatur ulang kata sandi. Token mungkin sudah kedaluwarsa.')
        return
      }
      setDone(true)
      window.setTimeout(() => {
        router.push('/sign-in')
      }, 2200)
    } catch {
      setError('Terjadi kesalahan saat mengatur ulang kata sandi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="auth-card" aria-labelledby="reset-title">
      <span className="auth-kicker">ATUR ULANG KATA SANDI</span>
      <h1 id="reset-title">Kata Sandi Baru</h1>
      <p className="auth-description">
        Buat kata sandi baru minimal 8 karakter untuk mengamankan kembali akun Anda.
      </p>

      {done ? (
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
          <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Kata sandi berhasil diperbarui!</strong>
            <p style={{ margin: '4px 0 0' }}>
              Mengalihkan ke halaman masuk…
            </p>
          </div>
        </div>
      ) : !token || tokenError ? (
        <div style={{ marginBottom: 16 }}>
          <p role="alert" className="auth-error">
            Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.
          </p>
          <Link
            href="/forgot-password"
            className="auth-submit"
            style={{ textDecoration: 'none', justifyContent: 'center', marginTop: 12 }}
          >
            Minta Tautan Reset Baru
            <ArrowRight size={16} />
          </Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <label className="form-field" htmlFor="reset-password">
            Kata sandi baru
            <input
              id="reset-password"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Minimal 8 karakter"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="form-field" htmlFor="reset-confirm">
            Konfirmasi kata sandi baru
            <input
              id="reset-confirm"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Ulangi kata sandi baru"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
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
            {busy ? 'Menyimpan…' : 'Simpan Kata Sandi Baru'}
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
  )
}

export default function ResetPasswordPage() {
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
      <Suspense fallback={<section className="auth-card"><p className="auth-description">Memuat…</p></section>}>
        <ResetPasswordFormInner />
      </Suspense>
      <p className="auth-footnote">Masuk dengan aman, tetap dekat.</p>
    </main>
  )
}
