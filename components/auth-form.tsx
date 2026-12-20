'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, useEffect, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { ArrowRight, MessageCircle } from 'lucide-react'

type AuthMode = 'sign-in' | 'sign-up'

interface AuthFormProps {
  mode?: AuthMode
}

function getAuthErrorMessage(
  error: { code?: string; message?: string } | null | undefined,
  mode: AuthMode,
): string {
  const code = error?.code ?? ''
  if (code === 'INVALID_EMAIL_OR_PASSWORD') {
    return 'Email atau kata sandi salah. Silakan periksa kembali.'
  }
  if (code === 'USER_ALREADY_EXISTS' || code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') {
    return 'Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.'
  }
  if (code === 'INVALID_EMAIL') {
    return 'Format email tidak valid.'
  }
  if (code === 'PASSWORD_TOO_SHORT') {
    return 'Kata sandi minimal 8 karakter.'
  }
  if (code === 'PASSWORD_TOO_LONG') {
    return 'Kata sandi terlalu panjang.'
  }
  if (code === 'ACCOUNT_NOT_LINKED' || code === 'account_not_linked') {
    return 'Email ini sudah terdaftar dengan metode lain. Silakan masuk dengan email & kata sandi terlebih dahulu.'
  }
  return mode === 'sign-up'
    ? error?.message || 'Gagal mendaftar. Silakan coba lagi.'
    : error?.message || 'Gagal masuk. Periksa email dan kata sandi Anda.'
}

export function AuthForm({ mode = 'sign-in' }: AuthFormProps) {
  const router = useRouter()
  const isSignUp = mode === 'sign-up'

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const oauthErr = params.get('error')
    if (!oauthErr) return
    if (oauthErr === 'account_not_linked') {
      setError('Email ini sudah terdaftar sebelumnya namun belum terhubung ke Google. Silakan masuk dengan email & kata sandi Anda.')
    } else if (oauthErr === 'access_denied') {
      setError('Login Google dibatalkan.')
    } else if (oauthErr === 'state_mismatch' || oauthErr === 'invalid_code') {
      setError('Sesi login Google kedaluwarsa. Silakan coba lagi.')
    } else {
      setError(`Gagal masuk dengan Google (${oauthErr}). Silakan coba lagi.`)
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    const trimmedEmail = email.trim().toLowerCase()
    const trimmedName = name.trim()

    if (isSignUp && !trimmedName) {
      setError('Nama lengkap wajib diisi.')
      return
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Masukkan alamat email yang valid.')
      return
    }
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.')
      return
    }
    if (isSignUp && password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.')
      return
    }

    setBusy(true)
    try {
      if (isSignUp) {
        const result = await authClient.signUp.email({
          name: trimmedName,
          email: trimmedEmail,
          password,
          callbackURL: '/',
        })
        if (result.error) {
          setError(getAuthErrorMessage(result.error, 'sign-up'))
          return
        }
      } else {
        const result = await authClient.signIn.email({
          email: trimmedEmail,
          password,
          callbackURL: '/',
        })
        if (result.error) {
          setError(getAuthErrorMessage(result.error, 'sign-in'))
          return
        }
      }
      router.push('/')
      router.refresh()
    } catch {
      setError(
        isSignUp
          ? 'Terjadi kesalahan saat mendaftar. Silakan coba lagi.'
          : 'Terjadi kesalahan saat masuk. Silakan coba lagi.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function signInWithGoogle() {
    setGoogleBusy(true)
    setError('')
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: origin ? `${origin}/` : '/',
        errorCallbackURL: origin ? `${origin}/sign-in` : '/sign-in',
      })
      if (result?.error) {
        setError(result.error.message || 'Google belum dapat digunakan. Periksa konfigurasi OAuth dan coba lagi.')
      } else if (result?.data && typeof result.data === 'object' && 'url' in result.data && typeof result.data.url === 'string') {
        window.location.href = result.data.url
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google belum dapat digunakan. Periksa konfigurasi OAuth dan coba lagi.')
    } finally {
      setGoogleBusy(false)
    }
  }

  const disabled = busy || googleBusy

  return (
    <main className="auth-page">
      <div className="auth-brand">
        <span className="brand-mark" style={{ background: '#ffffff', overflow: 'hidden', padding: 2 }}>
          <img src="/celoteh-logo.png" alt="Cuit Cuit" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </span>
        <span>
          cuit<span className="brand-chat"> cuit</span>
        </span>
      </div>
      <section className="auth-card" aria-labelledby="auth-title">
        <span className="auth-kicker">RUANG KECIL, CERITA BESAR</span>
        <h1 id="auth-title">
          {isSignUp ? 'Daftar' : 'Masuk'}
        </h1>
        <p className="auth-description">
          {isSignUp
            ? 'Daftar dengan email atau lanjutkan dengan Google.'
            : 'Masuk dengan email atau lanjutkan dengan Google.'}
        </p>

        <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          {isSignUp && (
            <label className="form-field" htmlFor="auth-name">
              Nama lengkap
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Nama Anda"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={disabled}
                required
              />
            </label>
          )}

          <label className="form-field" htmlFor="auth-email">
            Email
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="nama@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={disabled}
              required
            />
          </label>

          <label className="form-field" htmlFor="auth-password">
            Kata sandi
            <input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              placeholder="Minimal 8 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={disabled}
              required
            />
          </label>

          {isSignUp && (
            <>
              <p className="auth-hint">Gunakan minimal 8 karakter.</p>
              <label className="form-field" htmlFor="auth-confirm-password">
                Konfirmasi kata sandi
                <input
                  id="auth-confirm-password"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={disabled}
                  required
                />
              </label>
            </>
          )}

          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}

          <button className="auth-submit" type="submit" disabled={disabled}>
            {busy
              ? isSignUp
                ? 'Mendaftarkan…'
                : 'Memeriksa…'
              : isSignUp
                ? 'Daftar dengan Email'
                : 'Masuk dengan Email'}
            <ArrowRight size={16} />
          </button>
        </form>

        <div className="auth-divider">atau</div>

        <button
          className="google-submit"
          type="button"
          onClick={() => void signInWithGoogle()}
          disabled={disabled}
        >
          <GoogleMark />
          {googleBusy ? 'Menghubungkan…' : 'Lanjutkan dengan Google'}
          <ArrowRight size={16} />
        </button>

        <p className="auth-switch">
          {isSignUp ? (
            <>
              Sudah punya akun? <Link href="/sign-in">Masuk</Link>
            </>
          ) : (
            <>
              Belum punya akun? <Link href="/sign-up">Daftar</Link>
            </>
          )}
        </p>
      </section>
      <p className="auth-footnote">Masuk dengan aman, tetap dekat.</p>
    </main>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.28-1.93-6.14-4.53H2.17v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.86 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.36-2.11V7.05H2.17A11 11 0 0 0 1 12c0 1.78.43 3.46 1.17 4.95l3.69-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.36c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.83 6.05l3.69 2.84c.86-2.6 3.28-4.53 6.14-4.53Z"
      />
    </svg>
  )
}
