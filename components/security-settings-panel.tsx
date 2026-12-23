'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { CheckCircle2, Fingerprint, KeyRound, Link2, Lock, ShieldCheck, Trash2 } from 'lucide-react'
import {
  changeUserEmailPassword,
  disableSecurityFingerprint,
  disableSecurityPin,
  enableSecurityFingerprint,
  getSecurityPinStatus,
  setOrUpdateSecurityPin,
  updateSecurityFingerprintOptions,
  updateSecurityPinOptions,
  type SecurityPinStatus,
} from '@/app/actions/security'
import { authClient } from '@/lib/auth-client'
import { isPlatformBiometricAvailable, registerFingerprintCredential } from '@/lib/webauthn-client'

function formatIndoDate(iso: string | null): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function SecuritySettingsPanel() {
  const [status, setStatus] = useState<SecurityPinStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [bioAvailable, setBioAvailable] = useState<boolean | null>(null)
  const [linkingGoogle, setLinkingGoogle] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  // PIN states
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [requireOnLogin, setRequireOnLogin] = useState(true)
  const [requireOnWithdraw, setRequireOnWithdraw] = useState(true)
  const [disablePinInput, setDisablePinInput] = useState('')
  const [showDisableForm, setShowDisableForm] = useState(false)

  // Fingerprint states
  const [fpRequireOnLogin, setFpRequireOnLogin] = useState(true)
  const [fpRequireOnWithdraw, setFpRequireOnWithdraw] = useState(true)

  // Change password states
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdMsg, setPwdMsg] = useState('')
  const [pwdErr, setPwdErr] = useState('')
  const [pwdBusy, setPwdBusy] = useState(false)

  async function refreshStatus() {
    const s = await getSecurityPinStatus()
    if (s) {
      setStatus(s)
      if (s.hasPin) {
        setRequireOnLogin(s.requireOnLogin)
        setRequireOnWithdraw(s.requireOnWithdraw)
      }
      if (s.hasFingerprint) {
        setFpRequireOnLogin(s.fingerprintRequireOnLogin)
        setFpRequireOnWithdraw(s.fingerprintRequireOnWithdraw)
      }
    }
  }

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const [s, avail] = await Promise.all([
          getSecurityPinStatus(),
          isPlatformBiometricAvailable(),
        ])
        if (!active) return
        setBioAvailable(avail)
        setStatus(s)
        if (s?.hasPin) {
          setRequireOnLogin(s.requireOnLogin)
          setRequireOnWithdraw(s.requireOnWithdraw)
        }
        if (s?.hasFingerprint) {
          setFpRequireOnLogin(s.fingerprintRequireOnLogin)
          setFpRequireOnWithdraw(s.fingerprintRequireOnWithdraw)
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
      const hadFingerprint = Boolean(status?.hasFingerprint)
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
      setShowDisableForm(false)
      await refreshStatus()
      setMsg(
        hadFingerprint
          ? 'PIN keamanan 6 digit aktif. Keamanan Sidik Jari otomatis dinonaktifkan.'
          : status?.hasPin
            ? 'PIN keamanan berhasil diperbarui.'
            : 'PIN keamanan 6 digit berhasil diaktifkan.',
      )
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function handlePinOptionChange(nextLogin: boolean, nextWithdraw: boolean) {
    if (!status?.hasPin) {
      setRequireOnLogin(nextLogin)
      setRequireOnWithdraw(nextWithdraw)
      return
    }
    const isWeakening =
      (status.requireOnLogin && !nextLogin) ||
      (status.requireOnWithdraw && !nextWithdraw)
    let pinForCheck = currentPin.trim()
    if (isWeakening && !/^\d{6}$/.test(pinForCheck)) {
      const entered = window.prompt('Masukkan PIN keamanan 6 digit saat ini untuk menonaktifkan proteksi:')
      if (!entered) {
        setRequireOnLogin(status.requireOnLogin)
        setRequireOnWithdraw(status.requireOnWithdraw)
        return
      }
      pinForCheck = entered.trim()
    }
    setRequireOnLogin(nextLogin)
    setRequireOnWithdraw(nextWithdraw)
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const res = await updateSecurityPinOptions({
        requireOnLogin: nextLogin,
        requireOnWithdraw: nextWithdraw,
        currentPin: pinForCheck || undefined,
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

  async function handleEnableFingerprint() {
    if (!status) return
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const hadPin = Boolean(status.hasPin)
      const cred = await registerFingerprintCredential({
        userId: status.userId,
        userName: status.userEmail || status.userId,
        userDisplayName: status.userName || status.userEmail || 'Pengguna Cuit Cuit',
      })
      const res = await enableSecurityFingerprint({
        credentialId: cred.credentialId,
        deviceLabel: cred.deviceLabel,
        requireOnLogin: fpRequireOnLogin,
        requireOnWithdraw: fpRequireOnWithdraw,
      })
      if (!res.ok) {
        setErr(res.error || 'Gagal mengaktifkan keamanan sidik jari.')
        return
      }
      window.sessionStorage.setItem(`hc_pin_verified_${status.userId}`, '1')
      await refreshStatus()
      setMsg(
        hadPin
          ? 'Sidik jari berhasil diaktifkan. Keamanan PIN otomatis dinonaktifkan.'
          : 'Sidik jari berhasil diaktifkan.',
      )
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal mendaftarkan sidik jari.')
    } finally {
      setBusy(false)
    }
  }

  async function handleFpOptionChange(nextLogin: boolean, nextWithdraw: boolean) {
    setFpRequireOnLogin(nextLogin)
    setFpRequireOnWithdraw(nextWithdraw)
    if (!status?.hasFingerprint) return
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const res = await updateSecurityFingerprintOptions({
        requireOnLogin: nextLogin,
        requireOnWithdraw: nextWithdraw,
      })
      if (!res.ok) {
        setErr(res.error || 'Gagal memperbarui opsi sidik jari.')
        await refreshStatus()
        return
      }
      if (status.userId && nextLogin) {
        window.sessionStorage.setItem(`hc_pin_verified_${status.userId}`, '1')
      }
      await refreshStatus()
      setMsg('Pengaturan penggunaan sidik jari berhasil disimpan.')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memperbarui opsi sidik jari.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDisableFingerprint() {
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const res = await disableSecurityFingerprint()
      if (!res.ok) {
        setErr(res.error || 'Gagal menonaktifkan sidik jari.')
        return
      }
      if (status?.userId) {
        window.sessionStorage.removeItem(`hc_pin_verified_${status.userId}`)
      }
      await refreshStatus()
      setMsg('Keamanan sidik jari berhasil dinonaktifkan.')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menonaktifkan sidik jari.')
    } finally {
      setBusy(false)
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault()
    setPwdMsg('')
    setPwdErr('')
    if (newPassword.length < 8) {
      setPwdErr('Kata sandi baru minimal 8 karakter.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPwdErr('Konfirmasi kata sandi baru tidak cocok.')
      return
    }
    setPwdBusy(true)
    try {
      const res = await changeUserEmailPassword({ currentPassword, newPassword })
      if (!res.ok) {
        setPwdErr(res.error || 'Gagal mengubah kata sandi.')
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      await refreshStatus()
      setPwdMsg('Kata sandi berhasil diubah. Penggantian berikutnya dapat dilakukan dalam 7 hari.')
    } catch (e) {
      setPwdErr(e instanceof Error ? e.message : 'Gagal mengubah kata sandi.')
    } finally {
      setPwdBusy(false)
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
          <h3 style={{ margin: 0 }}><ShieldCheck size={16} /> Metode Keamanan Aktif</h3>
          {!loading && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                background: status?.activeMethod !== 'none' ? '#dcfce7' : '#f1f5f9',
                color: status?.activeMethod !== 'none' ? '#166534' : '#475569',
                border: `1px solid ${status?.activeMethod !== 'none' ? '#86efac' : '#cbd5e1'}`,
              }}
            >
              {status?.activeMethod === 'fingerprint'
                ? 'Sidik Jari Aktif (PIN Nonaktif)'
                : status?.activeMethod === 'pin'
                  ? 'PIN Aktif (Sidik Jari Nonaktif)'
                  : 'Belum Aktif'}
            </span>
          )}
        </div>
        <p className="hc-muted" style={{ marginTop: 6, marginBottom: 0 }}>
          Pilih salah satu: jika <strong>Sidik Jari</strong> aktif maka <strong>PIN</strong> otomatis tidak aktif, dan sebaliknya.
        </p>

        {msg && <div className="hc-alert" style={{ marginTop: 12 }}>{msg}</div>}
        {err && (
          <div
            className="hc-alert"
            style={{ marginTop: 12, background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
          >
            {err}
          </div>
        )}
      </div>

      {/* Kartu Sidik Jari */}
      <div className="hc-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}><Fingerprint size={16} /> Keamanan Sidik Jari (Biometrik)</h3>
          {!loading && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                background: status?.hasFingerprint ? '#dcfce7' : '#f1f5f9',
                color: status?.hasFingerprint ? '#166534' : '#475569',
                border: `1px solid ${status?.hasFingerprint ? '#86efac' : '#cbd5e1'}`,
              }}
            >
              {status?.hasFingerprint ? 'Aktif' : 'Nonaktif'}
            </span>
          )}
        </div>
        <p className="hc-muted" style={{ marginTop: 6, marginBottom: 12 }}>
          Gunakan sensor sidik jari / Touch ID / Face ID perangkat untuk membuka sesi login baru. Mengaktifkan sidik jari akan menonaktifkan PIN secara otomatis.
        </p>

        {bioAvailable === false && (
          <div
            className="hc-alert"
            style={{ marginBottom: 12, background: '#fef3c7', color: '#92400e', borderColor: '#fcd34d' }}
          >
            Perangkat atau browser ini belum mendukung autentikasi sidik jari / biometrik. Gunakan PIN 6 digit sebagai alternatif.
          </div>
        )}

        <div className="hc-field-stack" style={{ marginBottom: 14 }}>
          <label className="hc-toggle-row">
            <span>Wajib sidik jari saat login baru</span>
            <input
              type="checkbox"
              checked={fpRequireOnLogin}
              disabled={busy || loading}
              onChange={(e) => void handleFpOptionChange(e.target.checked, fpRequireOnWithdraw)}
            />
          </label>
          <label className="hc-toggle-row">
            <span>Wajib sidik jari saat penarikan saldo</span>
            <input
              type="checkbox"
              checked={fpRequireOnWithdraw}
              disabled={busy || loading}
              onChange={(e) => void handleFpOptionChange(fpRequireOnLogin, e.target.checked)}
            />
          </label>
        </div>

        {status?.hasFingerprint && status.fingerprintDeviceLabel && (
          <p className="hc-muted" style={{ fontSize: 12, marginTop: 0, marginBottom: 12 }}>
            Terdaftar pada: <strong>{status.fingerprintDeviceLabel}</strong>
          </p>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="hc-btn-primary"
            disabled={busy || loading || bioAvailable === false}
            onClick={() => void handleEnableFingerprint()}
          >
            <Fingerprint size={15} />
            {status?.hasFingerprint ? 'Daftarkan Ulang Sidik Jari' : 'Aktifkan Sidik Jari'}
          </button>
          {status?.hasFingerprint && (
            <button
              type="button"
              className="hc-btn-small"
              style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
              disabled={busy}
              onClick={() => void handleDisableFingerprint()}
            >
              <Trash2 size={14} /> Nonaktifkan Sidik Jari
            </button>
          )}
        </div>
      </div>

      {/* Kartu PIN */}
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
              {status?.hasPin ? 'Aktif' : 'Nonaktif'}
            </span>
          )}
        </div>
        <p className="hc-muted" style={{ marginTop: 6, marginBottom: 12 }}>
          Gunakan PIN 6 digit untuk melindungi sesi login baru dan setiap pengajuan penarikan saldo. Mengaktifkan PIN akan menonaktifkan sidik jari secara otomatis.
        </p>

        <div className="hc-field-stack" style={{ marginBottom: 14 }}>
          <label className="hc-toggle-row">
            <span>Wajib PIN saat login baru</span>
            <input
              type="checkbox"
              checked={requireOnLogin}
              disabled={busy || loading}
              onChange={(e) => void handlePinOptionChange(e.target.checked, requireOnWithdraw)}
            />
          </label>
          <label className="hc-toggle-row">
            <span>Wajib PIN saat penarikan saldo</span>
            <input
              type="checkbox"
              checked={requireOnWithdraw}
              disabled={busy || loading}
              onChange={(e) => void handlePinOptionChange(requireOnLogin, e.target.checked)}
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

      {/* Kartu Ganti Kata Sandi Email (Cooldown 1 Minggu) */}
      <div className="hc-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}><KeyRound size={16} /> Ganti Kata Sandi Email</h3>
          {!loading && status?.hasPasswordAccount && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                background: status.canChangePassword ? '#dcfce7' : '#fef3c7',
                color: status.canChangePassword ? '#166534' : '#92400e',
                border: `1px solid ${status.canChangePassword ? '#86efac' : '#fcd34d'}`,
              }}
            >
              {status.canChangePassword
                ? 'Dapat Diubah'
                : `Tunggu ${status.passwordCooldownRemainingDays} hari`}
            </span>
          )}
        </div>
        <p className="hc-muted" style={{ marginTop: 6, marginBottom: 12 }}>
          Demi keamanan, kata sandi akun email hanya dapat diganti minimal <strong>1 minggu (7 hari) sekali</strong>.
          {status?.passwordLastChangedAt ? (
            <> Terakhir diubah: <strong>{formatIndoDate(status.passwordLastChangedAt)}</strong>.</>
          ) : null}
          {!status?.canChangePassword && status?.passwordNextAllowedAt ? (
            <> Bisa diganti kembali pada: <strong>{formatIndoDate(status.passwordNextAllowedAt)}</strong>.</>
          ) : null}
        </p>

        {pwdMsg && <div className="hc-alert" style={{ marginBottom: 12 }}>{pwdMsg}</div>}
        {pwdErr && (
          <div
            className="hc-alert"
            style={{ marginBottom: 12, background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
          >
            {pwdErr}
          </div>
        )}

        {!loading && !status?.hasPasswordAccount ? (
          <p className="hc-muted" style={{ margin: 0 }}>
            Akun Anda masuk menggunakan Google sehingga tidak memiliki kata sandi email untuk diubah.
          </p>
        ) : (
          <form className="hc-field-stack" onSubmit={(e) => void handleChangePassword(e)}>
            <label>
              Kata sandi saat ini
              <input
                type="password"
                autoComplete="current-password"
                placeholder="Masukkan kata sandi lama"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={pwdBusy || loading || !status?.canChangePassword}
                required
              />
            </label>
            <label>
              Kata sandi baru (minimal 8 karakter)
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={pwdBusy || loading || !status?.canChangePassword}
                required
              />
            </label>
            <label>
              Konfirmasi kata sandi baru
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Ulangi kata sandi baru"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={pwdBusy || loading || !status?.canChangePassword}
                required
              />
            </label>
            <button
              type="submit"
              className="hc-btn-primary hc-self-start"
              disabled={pwdBusy || loading || !status?.canChangePassword}
            >
              <KeyRound size={15} /> {pwdBusy ? 'Menyimpan…' : 'Simpan Kata Sandi Baru'}
            </button>
          </form>
        )}
      </div>

      {/* Kartu Hubungkan Google */}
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
