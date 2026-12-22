'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { CheckCircle2, Link2, Lock, ShieldCheck, Trash2 } from 'lucide-react'
import {
  disableSecurityPin,
  getSecurityPinStatus,
  setOrUpdateSecurityPin,
  updateSecurityPinOptions,
  type SecurityPinStatus,
} from '@/app/actions/security'
import { authClient } from '@/lib/auth-client'

export function SecuritySettingsPanel() {
  const [status, setStatus] = useState<SecurityPinStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [linkingGoogle, setLinkingGoogle] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [requireOnLogin, setRequireOnLogin] = useState(true)
  const [requireOnWithdraw, setRequireOnWithdraw] = useState(true)
  const [disablePinInput, setDisablePinInput] = useState('')
  const [showDisableForm, setShowDisableForm] = useState(false)

  async function refreshStatus() {
    const s = await getSecurityPinStatus()
    if (s) {
      setStatus(s)
      if (s.hasPin) {
        setRequireOnLogin(s.requireOnLogin)
        setRequireOnWithdraw(s.requireOnWithdraw)
      }
    }
  }

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const s = await getSecurityPinStatus()
        if (!active) return
        setStatus(s)
        if (s?.hasPin) {
          setRequireOnLogin(s.requireOnLogin)
          setRequireOnWithdraw(s.requireOnWithdraw)
        }
      } catch (e) {
        if (active) setErr(e instanceof Error ? e.message : 'Gagal memuat status keamanan.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  async function handleSavePin(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    setErr('')
    if (newPin.length !== 6) {
      setErr('PIN baru harus terdiri dari 6 digit angka.')
      return
    }
    if (newPin !== confirmPin) {
      setErr('Konfirmasi PIN tidak cocok.')
      return
    }
    setBusy(true)
    try {
      const res = await setOrUpdateSecurityPin({
        currentPin: status?.hasPin ? currentPin : undefined,
        newPin,
        requireOnLogin,
        requireOnWithdraw,
      })
      if (!res.ok) {
        setErr(res.error || 'Gagal menyimpan PIN.')
        return
      }
      if (status?.userId) {
        window.sessionStorage.setItem(`hc_pin_verified_${status.userId}`, '1')
      }
      setCurrentPin('')
      setNewPin('')
      setConfirmPin('')
      await refreshStatus()
      setMsg(status?.hasPin ? 'PIN keamanan berhasil diperbarui.' : 'PIN keamanan 6 digit berhasil diaktifkan.')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function handleOptionChange(nextLogin: boolean, nextWithdraw: boolean) {
    setRequireOnLogin(nextLogin)
    setRequireOnWithdraw(nextWithdraw)
    if (!status?.hasPin) return
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const res = await updateSecurityPinOptions({
        requireOnLogin: nextLogin,
        requireOnWithdraw: nextWithdraw,
      })
      if (!res.ok) {
        setErr(res.error || 'Gagal memperbarui opsi PIN.')
        await refreshStatus()
        return
      }
      if (status.userId && nextLogin) {
        window.sessionStorage.setItem(`hc_pin_verified_${status.userId}`, '1')
      }
      await refreshStatus()
      setMsg('Pengaturan penggunaan PIN berhasil disimpan.')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memperbarui opsi PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDisablePin(e: FormEvent) {
    e.preventDefault()
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const res = await disableSecurityPin(disablePinInput)
      if (!res.ok) {
        setErr(res.error || 'PIN saat ini tidak sesuai.')
        return
      }
      if (status?.userId) {
        window.sessionStorage.removeItem(`hc_pin_verified_${status.userId}`)
      }
      setDisablePinInput('')
      setShowDisableForm(false)
      await refreshStatus()
      setMsg('PIN keamanan berhasil dinonaktifkan.')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menonaktifkan PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function handleLinkGoogle() {
    setMsg('')
    setErr('')
    setLinkingGoogle(true)
    try {
      const res = await authClient.linkSocial({
        provider: 'google',
        callbackURL: '/settings',
      })
      if (res && typeof res === 'object' && 'error' in res && res.error) {
        const errorObj = res.error as { message?: string }
        setErr(errorObj.message || 'Gagal menghubungkan akun Google.')
        setLinkingGoogle(false)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menghubungkan akun Google.')
      setLinkingGoogle(false)
    }
  }

  return (
    <div className="hc-stack">
      <div className="hc-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}><Lock size={16} /> Keamanan PIN (6 Digit)</h3>
          {!loading && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                background: status?.hasPin ? '#dcfce7' : '#f1f5f9',
                color: status?.hasPin ? '#166534' : '#475569',
                border: `1px solid ${status?.hasPin ? '#86efac' : '#cbd5e1'}`,
              }}
            >
              {status?.hasPin ? 'PIN Aktif' : 'Belum Aktif'}
            </span>
          )}
        </div>
        <p className="hc-muted" style={{ marginTop: 6, marginBottom: 12 }}>
          Gunakan PIN 6 digit untuk melindungi sesi login baru dan setiap pengajuan penarikan saldo.
        </p>

        {msg && <div className="hc-alert" style={{ marginBottom: 12 }}>{msg}</div>}
        {err && (
          <div
            className="hc-alert"
            style={{ marginBottom: 12, background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
          >
            {err}
          </div>
        )}

        <div className="hc-field-stack" style={{ marginBottom: 14 }}>
          <label className="hc-toggle-row">
            <span>Wajib PIN saat login baru</span>
            <input
              type="checkbox"
              checked={requireOnLogin}
              disabled={busy || loading}
              onChange={(e) => void handleOptionChange(e.target.checked, requireOnWithdraw)}
            />
          </label>
          <label className="hc-toggle-row">
            <span>Wajib PIN saat penarikan saldo</span>
            <input
              type="checkbox"
              checked={requireOnWithdraw}
              disabled={busy || loading}
              onChange={(e) => void handleOptionChange(requireOnLogin, e.target.checked)}
            />
          </label>
        </div>

        <form className="hc-field-stack" onSubmit={(e) => void handleSavePin(e)}>
          {status?.hasPin && (
            <label>
              PIN saat ini (6 digit)
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="••••••"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </label>
          )}
          <label>
            {status?.hasPin ? 'PIN baru (6 digit)' : 'Buat PIN baru (6 digit)'}
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••••"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </label>
          <label>
            Konfirmasi PIN baru
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••••"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="submit" className="hc-btn-primary" disabled={busy || loading}>
              <ShieldCheck size={15} /> {status?.hasPin ? 'Ubah PIN' : 'Aktifkan PIN'}
            </button>
            {status?.hasPin && (
              <button
                type="button"
                className="hc-btn-small"
                style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
                onClick={() => {
                  setShowDisableForm((prev) => !prev)
                  setDisablePinInput('')
                }}
              >
                <Trash2 size={14} /> Nonaktifkan PIN
              </button>
            )}
          </div>
        </form>

        {status?.hasPin && showDisableForm && (
          <form
            className="hc-field-stack"
            onSubmit={(e) => void handleDisablePin(e)}
            style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}
          >
            <label>
              Masukkan PIN saat ini untuk menonaktifkan
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="••••••"
                value={disablePinInput}
                onChange={(e) => setDisablePinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </label>
            <button
              type="submit"
              className="hc-btn-small hc-self-start"
              disabled={busy || disablePinInput.length !== 6}
              style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
            >
              Konfirmasi Nonaktifkan PIN
            </button>
          </form>
        )}
      </div>

      <div className="hc-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}><Link2 size={16} /> Hubungkan Akun Google</h3>
          {!loading && status?.googleLinked && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12,
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: 999,
                background: '#dcfce7',
                color: '#166534',
                border: '1px solid #86efac',
              }}
            >
              <CheckCircle2 size={14} /> Terhubung dengan Google
            </span>
          )}
        </div>
        <p className="hc-muted" style={{ marginTop: 6, marginBottom: 12 }}>
          {status?.googleLinked
            ? 'Akun Anda sudah terhubung dengan Google sehingga Anda dapat masuk lebih cepat dengan satu klik.'
            : 'Jika Anda mendaftar menggunakan email dan kata sandi, hubungkan akun Google Anda (dengan email yang sama) untuk login lebih mudah dan aman.'}
        </p>

        {!loading && !status?.googleLinked && (
          <button
            type="button"
            className="hc-btn-primary hc-self-start"
            disabled={linkingGoogle}
            onClick={() => void handleLinkGoogle()}
          >
            <Link2 size={15} /> {linkingGoogle ? 'Menghubungkan…' : 'Hubungkan Akun Google'}
          </button>
        )}
      </div>
    </div>
  )
}
