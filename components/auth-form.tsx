'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { ArrowRight, MessageCircle } from 'lucide-react'

type AuthFormProps = { mode: 'sign-in' | 'sign-up' }

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isSignUp = mode === 'sign-up'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = isSignUp
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password })
      if (result.error) {
        setError('Tidak dapat masuk dengan detail tersebut. Periksa kembali dan coba lagi.')
        return
      }
      router.push('/')
      router.refresh()
    } catch {
      setError('Terjadi kendala. Silakan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-brand"><span className="brand-mark"><MessageCircle size={19} strokeWidth={2.4} /></span><span>halo<span className="brand-chat">chat</span></span></div>
      <section className="auth-card" aria-labelledby="auth-title">
        <span className="auth-kicker">RUANG KECIL, CERITA BESAR</span>
        <h1 id="auth-title">{isSignUp ? 'Mulai ngobrol.' : 'Senang bertemu lagi.'}</h1>
        <p className="auth-description">{isSignUp ? 'Buat akun dan temukan orang-orangmu di HaloChat.' : 'Masuk dan lanjutkan percakapanmu.'}</p>
        <form onSubmit={handleSubmit} className="auth-form">
          {isSignUp && <label className="form-field"><span>Nama lengkap</span><input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Nama kamu" /></label>}
          <label className="form-field"><span>Email</span><input autoComplete="email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="kamu@email.com" /></label>
          <label className="form-field"><span>Kata sandi</span><input autoComplete={isSignUp ? 'new-password' : 'current-password'} type="password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 8 karakter" /></label>
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Sebentar…' : isSignUp ? 'Buat akun' : 'Masuk'}<ArrowRight size={17} /></button>
        </form>
        <p className="auth-switch">{isSignUp ? 'Sudah punya akun?' : 'Belum punya akun?'} <Link href={isSignUp ? '/sign-in' : '/sign-up'}>{isSignUp ? 'Masuk' : 'Daftar'}</Link></p>
      </section>
      <p className="auth-footnote">Pesan pribadi, terasa lebih dekat.</p>
    </main>
  )
}
