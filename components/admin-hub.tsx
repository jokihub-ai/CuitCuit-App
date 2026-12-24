'use client'

import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Coins, Film, Headphones, Inbox, Landmark, Megaphone, ShieldCheck, Sparkles, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { AdminPromoPanel } from '@/components/admin-promo-panel'
import { AdminCoinPanel } from '@/components/admin-coin-panel'
import { AdminVideoAdsPanel } from '@/components/admin-video-ads-panel'
import {
  getAdminOverview,
  getDepositDestinationSettings,
  setDepositEnabled,
  updateAdCost,
  updateDepositDestinationSettings,
} from '@/app/actions/features'
import { updateSupportContact, type SupportContactInfo } from '@/app/actions/support'
import { updateExtendedAdminRates } from '@/app/actions/upgrades'

type AdminData = Awaited<ReturnType<typeof getAdminOverview>>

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
    groupMinMembers?: number
    groupMinActiveMembers: number
    groupMinActiveDaysPerMember?: number
    pageMinAgeDays: number
    pageMinFollowers?: number
  }
  initialSupport?: SupportContactInfo
}) {
  const [data, setData] = useState(initial)
  const [dailyLogin, setDailyLogin] = useState(String(initialExtRates.dailyLogin))
  const [groupPerActiveMember, setGroupPerActiveMember] = useState(String(initialExtRates.groupPerActiveMember))
  const [pagePer1kViews, setPagePer1kViews] = useState(String(initialExtRates.pagePer1kViews))
  const [groupMinAgeDays, setGroupMinAgeDays] = useState(String(initialExtRates.groupMinAgeDays))
  const [groupMinMembers, setGroupMinMembers] = useState(String(initialExtRates.groupMinMembers ?? 5000))
  const [groupMinActiveMembers, setGroupMinActiveMembers] = useState(String(initialExtRates.groupMinActiveMembers))
  const [groupMinActiveDaysPerMember, setGroupMinActiveDaysPerMember] = useState(String(initialExtRates.groupMinActiveDaysPerMember ?? 20))
  const [pageMinAgeDays, setPageMinAgeDays] = useState(String(initialExtRates.pageMinAgeDays))
  const [pageMinFollowers, setPageMinFollowers] = useState(String(initialExtRates.pageMinFollowers ?? 5000))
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
  const [depBankName, setDepBankName] = useState('')
  const [depAccountNumber, setDepAccountNumber] = useState('')
  const [depAccountHolder, setDepAccountHolder] = useState('')
  const [depSupportContact, setDepSupportContact] = useState('')
  const [depEnabled, setDepEnabled] = useState(true)
  const [depToggleBusy, setDepToggleBusy] = useState(false)
  const [depSaving, setDepSaving] = useState(false)

  useEffect(() => {
    void getDepositDestinationSettings()
      .then((s) => {
        setDepBankName(s.bankName)
        setDepAccountNumber(s.accountNumber)
        setDepAccountHolder(s.accountHolder)
        setDepSupportContact(s.supportContact)
        setDepEnabled(s.depositEnabled ?? true)
      })
      .catch(() => undefined)
  }, [])
  const [busy, setBusy] = useState(false)
  type AdminSectionId = 'commission' | 'support' | 'deposit-bank' | 'deposit' | 'text-ads' | 'video-ads' | 'promo'
  const validAdminSections: AdminSectionId[] = ['commission', 'support', 'deposit-bank', 'deposit', 'text-ads', 'video-ads', 'promo']
  const [adminTab, setAdminTab] = useState<AdminSectionId | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('tab') as AdminSectionId | null
    const h = window.location.hash.replace('#', '') as AdminSectionId
    if (t && validAdminSections.includes(t)) {
      setAdminTab(t)
    } else if (t === ('general' as AdminSectionId)) {
      setAdminTab('commission')
    } else if (h && validAdminSections.includes(h)) {
      setAdminTab(h)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!adminTab) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeSection()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminTab])

  function openSection(id: AdminSectionId) {
    setMsg('')
    setAdminTab(id)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', id)
    window.history.replaceState(null, '', url.toString())
  }

  function closeSection() {
    setAdminTab(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('tab')
    url.hash = ''
    window.history.replaceState(null, '', url.toString())
  }

  const parsedDailyCost = Math.max(0, Math.floor(Number(adCost) || 0))
  const parsedDailyTarget = Math.max(1, Math.floor(Number(adTargetPerDay) || 1))
  const selectedPackage = AD_DURATION_PACKAGES.find((p) => p.days === previewDays) ?? AD_DURATION_PACKAGES[0]

  function packagePrice(days: number) {
    const gross = parsedDailyCost * days
    const discountPct = Math.min(100, Math.max(0, Math.floor(Number(adDiscounts[String(days)]) || 0)))
    const finalCost = Math.max(0, Math.round((gross * (100 - discountPct)) / 100))
    return { gross, discountPct, finalCost }
  }

  const pendingAdsCount = data.ads.filter((ad) => ad.status === 'pending').length
  const totalQueueCount = data.pendingTransactions.length + pendingAdsCount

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
        groupMinMembers: Number(groupMinMembers),
        groupMinActiveMembers: Number(groupMinActiveMembers),
        groupMinActiveDaysPerMember: Number(groupMinActiveDaysPerMember),
        pageMinAgeDays: Number(pageMinAgeDays),
        pageMinFollowers: Number(pageMinFollowers),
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
            <p>Pilih kategori panel admin di bawah untuk membuka halaman pengaturan.</p>
          </div>
          <Link className="hc-btn-small" href="/admin/queues">
            <Inbox size={14} /> Antrean & Daftar Iklan{totalQueueCount > 0 ? ` (${totalQueueCount})` : ''}
          </Link>
        </header>

        {!adminTab && msg && <div className="hc-alert">{msg}</div>}

        {(() => {
          const menuItems: Array<{
            id: AdminSectionId
            title: string
            description: string
            icon: ReactNode
            iconBg: string
            iconColor: string
          }> = [
            {
              id: 'commission',
              title: 'Komisi & Syarat',
              description: `Bonus login ${Number(dailyLogin || 0).toLocaleString('id-ID')} Koin · Umur grup/FP ${groupMinAgeDays || 60} hari.`,
              icon: <Sparkles size={19} />,
              iconBg: '#fef3c7',
              iconColor: '#d97706',
            },
            {
              id: 'support',
              title: 'Kontak Support',
              description: supportEmail || 'Atur email, nomor telepon, jam layanan, dan catatan bantuan.',
              icon: <Headphones size={19} />,
              iconBg: '#e6f4f1',
              iconColor: '#0f766e',
            },
            {
              id: 'deposit-bank',
              title: 'Pengaturan Deposit',
              description: `${depEnabled ? 'Deposit Aktif' : 'Deposit Nonaktif'} · ${depBankName ? `${depBankName} (${depAccountNumber || '-'})` : 'Atur rekening tujuan deposit.'}`,
              icon: <Landmark size={19} />,
              iconBg: depEnabled ? '#f0fdf4' : '#fef2f2',
              iconColor: depEnabled ? '#16a34a' : '#dc2626',
            },
            {
              id: 'deposit',
              title: 'Konversi & Koin',
              description: 'Kelola kurs konversi, paket koin, bonus tier, dan transaksi koin.',
              icon: <Coins size={19} />,
              iconBg: '#eff6ff',
              iconColor: '#2563eb',
            },
            {
              id: 'text-ads',
              title: 'Iklan Teks',
              description: `${rupiah(Number(adCost || 0))} / hari · Target ${Number(adTargetPerDay || 0).toLocaleString('id-ID')} tayangan / hari.`,
              icon: <Megaphone size={19} />,
              iconBg: '#f0fdf4',
              iconColor: '#16a34a',
            },
            {
              id: 'video-ads',
              title: 'Iklan Video',
              description: 'Moderasi dan kelola kampanye iklan video pengguna.',
              icon: <Film size={19} />,
              iconBg: '#fae8ff',
              iconColor: '#a21caf',
            },
            {
              id: 'promo',
              title: 'Promosi Grup/HP',
              description: 'Moderasi permintaan promosi grup dan halaman komunitas.',
              icon: <Inbox size={19} />,
              iconBg: '#eef2ff',
              iconColor: '#4f46e5',
            },
          ]

          const currentItem = menuItems.find((item) => item.id === adminTab) ?? null

          return (
            <>
              <div className="hc-settings-menu-card">
                {menuItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="hc-settings-menu-row"
                    onClick={() => openSection(item.id)}
                  >
                    <span
                      className="hc-settings-menu-icon"
                      style={{ background: item.iconBg, color: item.iconColor }}
                    >
                      {item.icon}
                    </span>
                    <span className="hc-settings-menu-text">
                      <strong>{item.title}</strong>
                      <small>{item.description}</small>
                    </span>
                    <ChevronRight size={18} className="hc-settings-menu-chevron" />
                  </button>
                ))}
              </div>

              {adminTab && currentItem && (
                <div
                  className="hc-settings-popup-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="hc-admin-popup-title"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) closeSection()
                  }}
                >
                  <div
                    className={`hc-settings-popup halo-anim-modal-in${
                      adminTab === 'deposit' || adminTab === 'text-ads' || adminTab === 'video-ads' || adminTab === 'promo' ? ' is-wide' : ''
                    }`}
                  >
                    <div className="hc-settings-popup-header">
                      <div className="hc-settings-popup-heading">
                        <span
                          className="hc-settings-menu-icon"
                          style={{ background: currentItem.iconBg, color: currentItem.iconColor }}
                        >
                          {currentItem.icon}
                        </span>
                        <div>
                          <h2 id="hc-admin-popup-title">{currentItem.title}</h2>
                          <p>{currentItem.description}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="hc-settings-popup-close"
                        aria-label="Tutup popup admin"
                        onClick={closeSection}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    <div className="hc-settings-popup-body hc-settings-popup-embed hc-settings-popup-flat">
                      {msg && <div className="hc-alert">{msg}</div>}
        {adminTab === 'deposit' && <AdminCoinPanel />}

        {adminTab === 'video-ads' && <AdminVideoAdsPanel />}

        {adminTab === 'commission' && (
        <form className="hc-card hc-field-stack" onSubmit={(e) => void saveRates(e)}>
          <h3>Pengaturan Komisi & Syarat</h3>
          <p className="hc-muted">Sesuaikan bonus koin login harian serta syarat klaim harian komisi grup &amp; FP (default umur 60 hari, 5.000 anggota/follower, 200 anggota aktif grup dengan minimal 20 hari aktif per bulan).</p>
          <label>Bonus Login Harian (Koin)<input type="number" min={0} value={dailyLogin} onChange={(e) => setDailyLogin(e.target.value)} /></label>
          <label>Komisi Grup per Anggota Aktif Harian (Koin, default 100)<input type="number" min={0} value={groupPerActiveMember} onChange={(e) => setGroupPerActiveMember(e.target.value)} /></label>
          <label>Syarat Umur Grup (hari, default 60)<input type="number" min={0} value={groupMinAgeDays} onChange={(e) => setGroupMinAgeDays(e.target.value)} /></label>
          <label>Syarat Minimal Total Anggota Grup (default 5000)<input type="number" min={0} value={groupMinMembers} onChange={(e) => setGroupMinMembers(e.target.value)} /></label>
          <label>Syarat Minimal Anggota Aktif/Online Grup (default 200)<input type="number" min={0} value={groupMinActiveMembers} onChange={(e) => setGroupMinActiveMembers(e.target.value)} /></label>
          <label>Syarat Minimal Hari Aktif per Anggota / Bulan (1–30 hari, default 20)<input type="number" min={1} max={30} value={groupMinActiveDaysPerMember} onChange={(e) => setGroupMinActiveDaysPerMember(e.target.value)} /></label>
          <label>Komisi Halaman per 1.000 Views (Koin)<input type="number" min={0} value={pagePer1kViews} onChange={(e) => setPagePer1kViews(e.target.value)} /></label>
          <label>Syarat Umur Halaman / Fans Page (hari, default 60)<input type="number" min={0} value={pageMinAgeDays} onChange={(e) => setPageMinAgeDays(e.target.value)} /></label>
          <label>Syarat Minimal Follower Halaman / FP (default 5000)<input type="number" min={0} value={pageMinFollowers} onChange={(e) => setPageMinFollowers(e.target.value)} /></label>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Simpan Komisi & Syarat</button>
        </form>
        )}

        {adminTab === 'support' && (
        <form className="hc-card hc-field-stack" onSubmit={(e) => void saveSupport(e)}>
          <h3>Pengaturan Kontak Support</h3>
          <p className="hc-muted">Informasi ini akan ditampilkan kepada pengguna di halaman Kontak Support dan Pengaturan.</p>
          <label>Email Support<input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@domainanda.com" /></label>
          <label>Nomor Telepon / Pesan<input type="text" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} placeholder="0812xxxxxxxx" /></label>
          <label>Jam Layanan<input type="text" value={supportHours} onChange={(e) => setSupportHours(e.target.value)} placeholder="Senin–Jumat, 09.00–17.00 WIB" /></label>
          <label>Catatan Bantuan<textarea rows={2} value={supportNote} onChange={(e) => setSupportNote(e.target.value)} placeholder="Pesan singkat untuk pengguna yang membutuhkan bantuan." /></label>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Simpan Kontak Support</button>
        </form>
        )}

        {adminTab === 'deposit-bank' && (
        <div className="hc-stack">
          <div className="hc-card hc-list-row" style={{ gap: 12 }}>
            <div>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Status Fitur Deposit
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: depEnabled ? '#dcfce7' : '#fee2e2',
                    color: depEnabled ? '#166534' : '#991b1b',
                    border: `1px solid ${depEnabled ? '#86efac' : '#fca5a5'}`,
                  }}
                >
                  {depEnabled ? 'Aktif' : 'Nonaktif'}
                </span>
              </strong>
              <p className="hc-muted" style={{ margin: '4px 0 0' }}>
                {depEnabled
                  ? 'Pengguna dapat mengajukan permintaan deposit saldo baru.'
                  : 'Pengajuan deposit saldo dan deposit koin baru sedang ditutup untuk pengguna.'}
              </p>
            </div>
            <button
              type="button"
              className={depEnabled ? 'hc-btn-small' : 'hc-btn-primary'}
              style={depEnabled ? { color: '#991b1b', borderColor: '#fca5a5' } : undefined}
              disabled={depToggleBusy}
              onClick={async () => {
                const next = !depEnabled
                setDepToggleBusy(true)
                setMsg('')
                try {
                  await setDepositEnabled(next)
                  setDepEnabled(next)
                  setMsg(next ? 'Fitur deposit berhasil diaktifkan.' : 'Fitur deposit berhasil dinonaktifkan.')
                } catch (err) {
                  setMsg(err instanceof Error ? err.message : 'Gagal mengubah status fitur deposit.')
                } finally {
                  setDepToggleBusy(false)
                }
              }}
            >
              {depToggleBusy ? 'Menyimpan...' : depEnabled ? 'Nonaktifkan Deposit' : 'Aktifkan Deposit'}
            </button>
          </div>
        <form
          className="hc-card hc-field-stack"
          onSubmit={async (e) => {
            e.preventDefault()
            setDepSaving(true)
            setMsg('')
            try {
              await updateDepositDestinationSettings({
                bankName: depBankName,
                accountNumber: depAccountNumber,
                accountHolder: depAccountHolder,
                supportContact: depSupportContact,
                depositEnabled: depEnabled,
              })
              setMsg('Rekening tujuan deposit berhasil disimpan.')
            } catch (err) {
              setMsg(err instanceof Error ? err.message : 'Gagal menyimpan rekening tujuan deposit.')
            } finally {
              setDepSaving(false)
            }
          }}
        >
          <h3>Rekening Tujuan Deposit</h3>
          <p className="hc-muted" style={{ margin: 0 }}>
            Informasi ini akan ditampilkan kepada pengguna setelah menekan tombol <strong>Deposit</strong>.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <label>Bank / E-Wallet
              <input value={depBankName} onChange={(e) => setDepBankName(e.target.value)} placeholder="Contoh: BCA" required />
            </label>
            <label>Nomor Rekening
              <input value={depAccountNumber} onChange={(e) => setDepAccountNumber(e.target.value)} placeholder="Contoh: 1234567890" required />
            </label>
            <label>Nama Penerima
              <input value={depAccountHolder} onChange={(e) => setDepAccountHolder(e.target.value)} placeholder="Contoh: PT CuitCuit Indonesia" required />
            </label>
            <label>Kontak Support
              <input value={depSupportContact} onChange={(e) => setDepSupportContact(e.target.value)} placeholder="Contoh: WhatsApp 0812-xxxx-xxxx" required />
            </label>
          </div>
          <button type="submit" className="hc-btn-primary hc-self-start" disabled={depSaving}>
            Simpan Rekening Deposit
          </button>
        </form>
        </div>
        )}

        {adminTab === 'text-ads' && (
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

        )}

        {adminTab === 'promo' && <AdminPromoPanel />}

                    </div>
                  </div>
                </div>
              )}
            </>
          )
        })()}
      </section>
    </main>
  )
}
