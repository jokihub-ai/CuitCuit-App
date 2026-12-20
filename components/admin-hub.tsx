'use client'

import { type FormEvent, useState } from 'react'
import { Check, ShieldCheck, Trash2, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  deleteTextAd,
  getAdminOverview,
  reviewTextAd,
  reviewWalletTransaction,
  updateAdCost,
} from '@/app/actions/features'
import { updateSupportContact, type SupportContactInfo } from '@/app/actions/support'
import { updateExtendedAdminRates } from '@/app/actions/upgrades'

type AdminData = Awaited<ReturnType<typeof getAdminOverview>>

const AD_STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu Konfirmasi',
  active: 'Aktif',
  paused: 'Dijeda',
  completed: 'Selesai',
  rejected: 'Ditolak',
}

const AD_DURATION_PACKAGES = [
  { days: 1, label: '1 Hari' },
  { days: 3, label: '3 Hari' },
  { days: 7, label: '1 Minggu (7 Hari)' },
  { days: 14, label: '2 Minggu (14 Hari)' },
  { days: 30, label: '1 Bulan (30 Hari)' },
] as const

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function AdminHub({
  initial,
  initialExtRates,
  initialSupport = { email: '', phone: '', hours: '', note: '' },
}: {
  initial: AdminData
  initialExtRates: {
    dailyLogin: number
    groupPerActiveMember: number
    pagePer1kViews: number
    groupMinAgeDays: number
    groupMinActiveMembers: number
    pageMinAgeDays: number
  }
  initialSupport?: SupportContactInfo
}) {
  const [data, setData] = useState(initial)
  const [dailyLogin, setDailyLogin] = useState(String(initialExtRates.dailyLogin))
  const [groupPerActiveMember, setGroupPerActiveMember] = useState(String(initialExtRates.groupPerActiveMember))
  const [pagePer1kViews, setPagePer1kViews] = useState(String(initialExtRates.pagePer1kViews))
  const [groupMinAgeDays, setGroupMinAgeDays] = useState(String(initialExtRates.groupMinAgeDays))
  const [groupMinActiveMembers, setGroupMinActiveMembers] = useState(String(initialExtRates.groupMinActiveMembers))
  const [pageMinAgeDays, setPageMinAgeDays] = useState(String(initialExtRates.pageMinAgeDays))
  const [adCost, setAdCost] = useState(String(initial.adCost))
  const [adTargetPerDay, setAdTargetPerDay] = useState(String(initial.adTargetPerDay))
  const [adDiscounts, setAdDiscounts] = useState<Record<string, number>>(() => ({
    '1': initial.adDiscounts?.['1'] ?? 0,
    '3': initial.adDiscounts?.['3'] ?? 0,
    '7': initial.adDiscounts?.['7'] ?? 0,
    '14': initial.adDiscounts?.['14'] ?? 0,
    '30': initial.adDiscounts?.['30'] ?? 0,
  }))
  const [previewDays, setPreviewDays] = useState<number>(1)
  const [supportEmail, setSupportEmail] = useState(initialSupport.email)
  const [supportPhone, setSupportPhone] = useState(initialSupport.phone)
  const [supportHours, setSupportHours] = useState(initialSupport.hours)
  const [supportNote, setSupportNote] = useState(initialSupport.note)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const parsedDailyCost = Math.max(0, Math.floor(Number(adCost) || 0))
  const parsedDailyTarget = Math.max(1, Math.floor(Number(adTargetPerDay) || 1))
  const selectedPackage = AD_DURATION_PACKAGES.find((p) => p.days === previewDays) ?? AD_DURATION_PACKAGES[0]

  function packagePrice(days: number) {
    const gross = parsedDailyCost * days
    const discountPct = Math.min(100, Math.max(0, Math.floor(Number(adDiscounts[String(days)]) || 0)))
    const finalCost = Math.max(0, Math.round((gross * (100 - discountPct)) / 100))
    return { gross, discountPct, finalCost }
  }

  const pendingAds = data.ads.filter((ad) => ad.status === 'pending')
  const reviewedAds = data.ads.filter((ad) => ad.status !== 'pending')

  async function refresh() {
    setData(await getAdminOverview())
  }

  async function saveRates(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      await updateExtendedAdminRates({
        dailyLogin: Number(dailyLogin),
        groupPerActiveMember: Number(groupPerActiveMember),
        pagePer1kViews: Number(pagePer1kViews),
        groupMinAgeDays: Number(groupMinAgeDays),
        groupMinActiveMembers: Number(groupMinActiveMembers),
        pageMinAgeDays: Number(pageMinAgeDays),
      })
      await refresh()
      setMsg('Nominal komisi dan syarat berhasil diperbarui.')
    } catch {
      setMsg('Gagal memperbarui komisi.')
    } finally {
      setBusy(false)
    }
  }

  async function saveSupport(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const saved = await updateSupportContact({
        email: supportEmail,
        phone: supportPhone,
        hours: supportHours,
        note: supportNote,
      })
      setSupportEmail(saved.email)
      setSupportPhone(saved.phone)
      setSupportHours(saved.hours)
      setSupportNote(saved.note)
      setMsg('Kontak support berhasil diperbarui.')
    } catch {
      setMsg('Gagal memperbarui kontak support.')
    } finally {
      setBusy(false)
    }
  }

  async function saveAdCost(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const res = await updateAdCost(Number(adCost), Number(adTargetPerDay), adDiscounts)
      setAdCost(String(res.adCost))
      if (res.adTargetPerDay !== undefined) setAdTargetPerDay(String(res.adTargetPerDay))
      if (res.adDiscounts && Object.keys(res.adDiscounts).length > 0) setAdDiscounts(res.adDiscounts)
      await refresh()
      setMsg(`Paket iklan & diskon diperbarui: ${rupiah(res.adCost)} / hari · target ${(res.adTargetPerDay ?? Number(adTargetPerDay)).toLocaleString('id-ID')} tayangan / hari.`)
    } catch {
      setMsg('Gagal memperbarui biaya iklan.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1><ShieldCheck size={20} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Panel Admin</h1>
            <p>Atur komisi harian/grup/fanspage, biaya iklan, proses deposit & penarikan, serta konfirmasi iklan teks.</p>
          </div>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        <form className="hc-card hc-field-stack" onSubmit={(e) => void saveRates(e)}>
          <h3>Pengaturan Komisi & Syarat</h3>
          <p className="hc-muted">Sesuaikan nominal komisi harian sekaligus syarat minimal umur dan anggota aktif harian (default 60 hari / 50 anggota aktif harian).</p>
          <label>Komisi Login Harian (Rp)<input type="number" min={0} value={dailyLogin} onChange={(e) => setDailyLogin(e.target.value)} /></label>
          <label>Komisi Grup per Anggota Aktif Harian (Rp, default 100)<input type="number" min={0} value={groupPerActiveMember} onChange={(e) => setGroupPerActiveMember(e.target.value)} /></label>
          <label>Syarat Umur Grup (hari, default 60)<input type="number" min={0} value={groupMinAgeDays} onChange={(e) => setGroupMinAgeDays(e.target.value)} /></label>
          <label>Syarat Minimal Anggota Aktif Harian Grup (default 50)<input type="number" min={0} value={groupMinActiveMembers} onChange={(e) => setGroupMinActiveMembers(e.target.value)} /></label>
          <label>Komisi Halaman per 1.000 Views (Rp)<input type="number" min={0} value={pagePer1kViews} onChange={(e) => setPagePer1kViews(e.target.value)} /></label>
          <label>Syarat Umur Halaman / Fans Page (hari, default 60)<input type="number" min={0} value={pageMinAgeDays} onChange={(e) => setPageMinAgeDays(e.target.value)} /></label>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Simpan Komisi & Syarat</button>
        </form>

        <form className="hc-card hc-field-stack" onSubmit={(e) => void saveSupport(e)}>
          <h3>Pengaturan Kontak Support</h3>
          <p className="hc-muted">Informasi ini akan ditampilkan kepada pengguna di halaman Kontak Support dan Pengaturan.</p>
          <label>Email Support<input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@domainanda.com" /></label>
          <label>Nomor WhatsApp / Telepon<input type="text" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} placeholder="0812xxxxxxxx" /></label>
          <label>Jam Layanan<input type="text" value={supportHours} onChange={(e) => setSupportHours(e.target.value)} placeholder="Senin–Jumat, 09.00–17.00 WIB" /></label>
          <label>Catatan Bantuan<textarea rows={2} value={supportNote} onChange={(e) => setSupportNote(e.target.value)} placeholder="Pesan singkat untuk pengguna yang membutuhkan bantuan." /></label>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Simpan Kontak Support</button>
        </form>

        <form className="hc-card hc-field-stack" onSubmit={(e) => void saveAdCost(e)}>
          <h3>Pengaturan Biaya Iklan</h3>
          <p className="hc-muted">Tarif harian otomatis menghitung biaya dan target tayangan untuk semua paket durasi (default Rp10.000 untuk 1.000 tayangan per 1 hari). Isi 0 jika ingin gratis.</p>
          <label>Biaya Iklan per Hari (Rp)<input type="number" min={0} value={adCost} onChange={(e) => setAdCost(e.target.value)} required /></label>
          <label>Target Tayangan per Hari<input type="number" min={1} value={adTargetPerDay} onChange={(e) => setAdTargetPerDay(e.target.value)} required /></label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, borderRadius: 12, border: '1px solid var(--border, #e2e8f0)', background: 'rgba(15, 118, 110, 0.04)' }}>
            <strong style={{ fontSize: 13 }}>Simulasi Paket Durasi Iklan</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {AD_DURATION_PACKAGES.map((pkg) => {
                const active = pkg.days === previewDays
                return (
                  <button
                    key={pkg.days}
                    type="button"
                    onClick={() => setPreviewDays(pkg.days)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 999,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: active ? '1px solid #0f766e' : '1px solid var(--border, #cbd5e1)',
                      background: active ? '#0f766e' : '#ffffff',
                      color: active ? '#ffffff' : '#0f172a',
                    }}
                  >
                    {pkg.label}
                  </button>
                )
              })}
            </div>

            {(() => {
              const sel = packagePrice(selectedPackage.days)
              return (
                <div style={{ fontSize: 13, color: '#0f172a', padding: '8px 10px', borderRadius: 8, background: '#ffffff', border: '1px solid var(--border, #e2e8f0)' }}>
                  Paket <strong>{selectedPackage.label}</strong>: Biaya{' '}
                  {sel.discountPct > 0 && sel.gross > 0 && (
                    <span style={{ textDecoration: 'line-through', color: '#64748b', marginRight: 6 }}>{rupiah(sel.gross)}</span>
                  )}
                  <strong>{sel.finalCost === 0 ? 'Gratis' : rupiah(sel.finalCost)}</strong>
                  {sel.discountPct > 0 && (
                    <span style={{ color: '#0f766e', marginLeft: 6 }}>(Diskon {sel.discountPct}%)</span>
                  )}
                  {' '}· Target <strong>{(parsedDailyTarget * selectedPackage.days).toLocaleString('id-ID')} tayangan</strong>
                </div>
              )
            })()}

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                    <th style={{ padding: '6px 8px' }}>Paket Durasi</th>
                    <th style={{ padding: '6px 8px' }}>Diskon (%)</th>
                    <th style={{ padding: '6px 8px' }}>Biaya Akhir</th>
                    <th style={{ padding: '6px 8px' }}>Target Tayangan</th>
                  </tr>
                </thead>
                <tbody>
                  {AD_DURATION_PACKAGES.map((pkg) => {
                    const active = pkg.days === previewDays
                    const info = packagePrice(pkg.days)
                    return (
                      <tr
                        key={pkg.days}
                        onClick={() => setPreviewDays(pkg.days)}
                        style={{
                          cursor: 'pointer',
                          borderBottom: '1px solid var(--border, #f1f5f9)',
                          background: active ? 'rgba(15, 118, 110, 0.08)' : 'transparent',
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        <td style={{ padding: '6px 8px' }}>{pkg.label}</td>
                        <td style={{ padding: '6px 8px' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={adDiscounts[String(pkg.days)] ?? 0}
                            onChange={(e) =>
                              setAdDiscounts((prev) => ({
                                ...prev,
                                [String(pkg.days)]: Math.min(100, Math.max(0, Math.floor(Number(e.target.value) || 0))),
                              }))
                            }
                            style={{ width: 72, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border, #cbd5e1)', fontSize: 13 }}
                            aria-label={`Diskon persen untuk ${pkg.label}`}
                          />
                        </td>
                        <td style={{ padding: '6px 8px' }}>
                          {info.discountPct > 0 && info.gross > 0 && (
                            <span style={{ textDecoration: 'line-through', color: '#64748b', marginRight: 6, fontSize: 12 }}>
                              {rupiah(info.gross)}
                            </span>
                          )}
                          <span>{info.finalCost === 0 ? 'Gratis' : rupiah(info.finalCost)}</span>
                        </td>
                        <td style={{ padding: '6px 8px' }}>{(parsedDailyTarget * pkg.days).toLocaleString('id-ID')} tayangan</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Simpan Pengaturan Iklan</button>
        </form>

        <div className="hc-card">
          <h3>Antrean Deposit & Penarikan ({data.pendingTransactions.length})</h3>
          {data.pendingTransactions.length === 0 ? (
            <p className="hc-muted">Tidak ada permintaan menunggu persetujuan.</p>
          ) : (
            <ul className="hc-list">
              {data.pendingTransactions.map((t) => (
                <li key={t.id} className="hc-list-row">
                  <div>
                    <strong>{t.type === 'deposit' ? 'Deposit' : 'Penarikan'} · {rupiah(Math.abs(t.amount))}</strong>
                    <div className="hc-muted">{t.userName} ({t.userEmail}) · {t.method} {t.destination ? `→ ${t.destination}` : ''}</div>
                    {t.note && <div className="hc-muted">Catatan: {t.note}</div>}
                  </div>
                  <div className="hc-row-actions">
                    <button
                      type="button"
                      className="hc-btn-small"
                      onClick={async () => { await reviewWalletTransaction(t.id, 'approve'); await refresh(); setMsg('Transaksi disetujui.') }}
                    >
                      <Check size={14} /> Setujui
                    </button>
                    <button
                      type="button"
                      className="hc-icon-danger"
                      onClick={async () => { await reviewWalletTransaction(t.id, 'reject'); await refresh(); setMsg('Transaksi ditolak.') }}
                      aria-label="Tolak"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="hc-card">
          <h3>Antrean Konfirmasi Iklan ({pendingAds.length})</h3>
          {pendingAds.length === 0 ? (
            <p className="hc-muted">Tidak ada iklan yang menunggu konfirmasi.</p>
          ) : (
            <ul className="hc-list">
              {pendingAds.map((ad) => (
                <li key={ad.id} className="hc-list-row">
                  <div>
                    <strong>{ad.title} · {ad.cost > 0 ? rupiah(ad.cost) : 'Gratis'}</strong>
                    <div className="hc-muted">{ad.body}</div>
                    <div className="hc-muted">Pengiklan: {ad.ownerName} ({ad.ownerEmail}) · Lokasi: {ad.placement} · Durasi: {ad.durationDays} hari · Target: {ad.targetImpressions.toLocaleString('id-ID')} tayangan</div>
                    {ad.targetUrl && <div className="hc-muted">Tautan: {ad.targetUrl}</div>}
                  </div>
                  <div className="hc-row-actions">
                    <button
                      type="button"
                      className="hc-btn-small"
                      onClick={async () => {
                        setMsg('')
                        try {
                          await reviewTextAd(ad.id, 'approve')
                          await refresh()
                          setMsg('Iklan disetujui dan sekarang aktif tayang.')
                        } catch (err) {
                          setMsg(err instanceof Error ? err.message : 'Gagal menyetujui iklan.')
                        }
                      }}
                    >
                      <Check size={14} /> Setujui
                    </button>
                    <button
                      type="button"
                      className="hc-icon-danger"
                      onClick={async () => {
                        setMsg('')
                        try {
                          await reviewTextAd(ad.id, 'reject')
                          await refresh()
                          setMsg(ad.cost > 0 ? `Iklan ditolak dan saldo ${rupiah(ad.cost)} dikembalikan.` : 'Iklan ditolak.')
                        } catch (err) {
                          setMsg(err instanceof Error ? err.message : 'Gagal menolak iklan.')
                        }
                      }}
                      aria-label="Tolak iklan"
                      title="Tolak & kembalikan saldo"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="hc-card">
          <h3>Daftar Iklan Teks ({reviewedAds.length})</h3>
          {reviewedAds.length === 0 ? (
            <p className="hc-muted">Belum ada iklan yang sudah diproses.</p>
          ) : (
            <ul className="hc-list">
              {reviewedAds.map((ad) => (
                <li key={ad.id} className="hc-list-row">
                  <div>
                    <strong>{ad.title}</strong>
                    <div className="hc-muted">
                      {ad.body} · ({ad.placement}, {AD_STATUS_LABEL[ad.status] ?? ad.status}, {ad.durationDays} hari, {ad.impressions.toLocaleString('id-ID')}/{ad.targetImpressions.toLocaleString('id-ID')} tayangan, {ad.cost > 0 ? rupiah(ad.cost) : 'Gratis'})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="hc-icon-danger"
                    onClick={async () => { await deleteTextAd(ad.id); await refresh() }}
                    aria-label="Hapus iklan"
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}
