'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { setDisplayName } from '@/app/actions/profile'
import { ArrowLeft, ArrowRight, MessageCircle } from 'lucide-react'

export function AuthForm() {
  const router = useRouter()
  const [phoneNumber, setPhoneNumber] = useState('')
  const [code, setCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [step, setStep] = useState<'phone' | 'code' | 'profile'>('phone')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber.trim())) {
      setError('Gunakan format internasional, contoh: +6281234567890.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await authClient.phoneNumber.sendOtp({ phoneNumber: phoneNumber.trim() })
      if (result.error) {
        setError('Kode belum terkirim. Periksa konfigurasi SMS atau coba lagi nanti.')
        return
      }
      setStep('code')
    } catch {
      setError('Kode belum terkirim. Periksa konfigurasi SMS atau coba lagi nanti.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await authClient.phoneNumber.verify({ phoneNumber: phoneNumber.trim(), code: code.trim() })
      if (result.error) {
        setError('Kode tidak valid atau sudah kedaluwarsa. Minta kode baru dan coba lagi.')
        return
      }
      const currentSession = await authClient.getSession()
      if (currentSession.data?.user.name === 'Pengguna Baru') {
        setStep('profile')
        return
      }
      router.push('/')
      router.refresh()
    } catch {
      setError('Kode tidak valid atau sudah kedaluwarsa. Minta kode baru dan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  async function completeProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await setDisplayName(displayName)
      router.push('/')
      router.refresh()
    } catch {
      setError('Nama belum tersimpan. Gunakan 2–80 karakter lalu coba lagi.')
    } finally {
      setBusy(false)
    }
  }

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
        <h1 id="auth-title">{step === 'phone' ? 'Masuk lewat nomor.' : step === 'code' ? 'Cek pesanmu.' : 'Pilih nama kamu.'}</h1>
        <p className="auth-description">{step === 'phone' ? 'Gunakan nomor HP atau akun Google untuk melanjutkan.' : step === 'code' ? `Kode verifikasi dikirim ke ${phoneNumber}.` : 'Nama ini akan terlihat oleh orang yang mengobrol denganmu. Nomor HP tetap pribadi.'}</p>
        {step === 'phone' ? <form onSubmit={requestCode} className="auth-form">
          <label className="form-field"><span>Nomor HP</span><input autoComplete="tel" type="tel" inputMode="tel" required value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="+6281234567890" aria-describedby="phone-format" /></label>
          <small id="phone-format" className="auth-hint">Masukkan kode negara, misalnya +62 untuk Indonesia.</small>
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Mengirim kode…' : 'Kirim kode SMS'}<ArrowRight size={17} /></button>
        </form> : step === 'code' ? <form onSubmit={verifyCode} className="auth-form">
          <label className="form-field"><span>Kode verifikasi</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6 digit kode" /></label>
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Memeriksa…' : 'Verifikasi dan masuk'}<ArrowRight size={17} /></button>
          <button className="auth-back" type="button" onClick={() => { setStep('phone'); setCode(''); setError('') }}><ArrowLeft size={15} /> Ubah nomor</button>
        </form> : <form onSubmit={completeProfile} className="auth-form">
          <label className="form-field"><span>Nama yang ditampilkan</span><input autoComplete="name" minLength={2} maxLength={80} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Nama kamu" /></label>
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Menyimpan…' : 'Lanjutkan'}<ArrowRight size={17} /></button>
        </form>}
        {step === 'phone' && <><div className="auth-divider"><span>atau</span></div><button className="google-submit" type="button" onClick={() => void signInWithGoogle()} disabled={busy}><GoogleMark />Lanjutkan dengan Google</button></>}
      </section>
      <p className="auth-footnote">Masuk dengan aman, tetap dekat.</p>
    </main>
  )
}

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.28-1.93-6.14-4.53H2.17v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.86 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.36-2.11V7.05H2.17A11 11 0 0 0 1 12c0 1.78.43 3.46 1.17 4.95l3.69-2.84Z"/><path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.83 6.05l3.69 2.84c.86-2.6 3.28-4.53 6.14-4.53Z"/></svg>
  }
