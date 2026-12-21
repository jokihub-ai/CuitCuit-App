'use client'

import { type FormEvent, useState } from 'react'
import Link from 'next/link'
import { Clock, ExternalLink, Eye, Flag, Megaphone, Pause, Pencil, Play, Save, Trash2, Users, Wallet, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  createTextAd,
  deleteTextAd,
  getAdPackageConfig,
  getCurrentWalletBalance,
  getMyAds,
  toggleAdStatus,
  updateMyTextAd,
  type TextAdItem,
} from '@/app/actions/features'

const PLACEMENT_LABEL: Record<string, string> = {
  all: 'Semua lokasi',
  personal: 'Halaman pribadi / Chat',
  group: 'Grup',
  fanspage: 'Fans Page / Komunitas',
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu Konfirmasi Admin',
  active: 'Aktif Tayang',
  paused: 'Dijeda',
  completed: 'Selesai',
  rejected: 'Ditolak (Saldo Dikembalikan)',
}

const DURATIONS = [
  { days: 1, label: '1 Hari' },
  { days: 3, label: '3 Hari' },
  { days: 7, label: '1 Minggu (7 Hari)' },
  { days: 14, label: '2 Minggu (14 Hari)' },
  { days: 30, label: '1 Bulan (30 Hari)' },
]

const MAX_AD_EDITS = 3

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function durationLabel(days: number) {
  return DURATIONS.find((d) => d.days === days)?.label ?? `${days} Hari`
}

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim()
  return trimmed.startsWith('https://') || trimmed.startsWith('http://')
}

function remainingTimeLabel(ad: TextAdItem) {
  if (ad.status === 'pending') return 'Belum mulai (menunggu konfirmasi admin)'
  if (ad.status === 'rejected') return 'Ditolak'
  if (ad.status === 'completed') return 'Selesai'
  if (!ad.expiresAt) return `${ad.durationDays} hari`
  const diffMs = new Date(ad.expiresAt).getTime() - Date.now()
  if (diffMs <= 0) return 'Waktu habis'
  const totalMinutes = Math.floor(diffMs / 60000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const mins = totalMinutes % 60
  if (days > 0) return `${days} hari ${hours} jam lagi`
  if (hours > 0) return `${hours} jam ${mins} menit lagi`
  return `${Math.max(1, mins)} menit lagi`
}

function AdPreviewBanner({ title, body, targetUrl }: { title: string; body: string; targetUrl: string }) {
  const safeUrl = isSafeHttpUrl(targetUrl) ? targetUrl.trim() : ''
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div className="hc-ad-banner" style={{ borderRadius: 10, border: '1px solid var(--border)' }} role="region" aria-label="Pratinjau iklan">
        <span className="hc-ad-badge">
          <Megaphone size={12} /> Iklan
        </span>
        <div className="hc-ad-content">
          <strong>{title || 'Judul iklan Anda'}</strong>
          <span>{body || 'Isi teks iklan akan tampil di sini.'}</span>
        </div>
        {safeUrl && (
          <a
            className="hc-ad-link"
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            Buka <ExternalLink size={12} />
          </a>
        )}
      </div>
      {safeUrl && (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="hc-muted"
          style={{ fontSize: 11, color: 'var(--primary)', wordBreak: 'break-all', textDecoration: 'underline' }}
        >
          Pratinjau link: {safeUrl}
        </a>
      )}
    </div>
  )
}

export function AdsHub({
  initialAds,
  initialBaseCost,
  initialBaseTarget,
  initialDiscounts = {},
  initialBalance,
}: {
  initialAds: TextAdItem[]
  initialBaseCost: number
  initialBaseTarget: number
  initialDiscounts?: Record<string, number>
  initialBalance: number
}) {
  const [ads, setAds] = useState(initialAds)
  const [baseCost, setBaseCost] = useState(initialBaseCost)
  const [baseTarget, setBaseTarget] = useState(initialBaseTarget)
  const [discounts, setDiscounts] = useState<Record<string, number>>(initialDiscounts)
  const [balance, setBalance] = useState(initialBalance)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [targetUrl, setTargetUrl] = useState('')
  const [placement, setPlacement] = useState<'personal' | 'group' | 'fanspage' | 'all'>('all')
  const [durationDays, setDurationDays] = useState<number>(1)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  // Edit state (max 3x, continuing existing schedule)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')
  const [editUrl, setEditUrl] = useState('')
  const [editPlacement, setEditPlacement] = useState<'personal' | 'group' | 'fanspage' | 'all'>('all')
  const [editBusy, setEditBusy] = useState(false)

  function startEdit(ad: TextAdItem) {
    setEditingId(ad.id)
    setEditTitle(ad.title)
    setEditBody(ad.body)
    setEditUrl(ad.targetUrl || '')
    setEditPlacement(
      (['personal', 'group', 'fanspage', 'all'].includes(ad.placement) ? ad.placement : 'all') as
        | 'personal'
        | 'group'
        | 'fanspage'
        | 'all',
    )
    setMsg('')
  }

  function cancelEdit() {
    setEditingId(null)
  }

  function calcPrice(days: number) {
    const gross = baseCost * days
    const discountPct = Math.min(100, Math.max(0, Math.floor(Number(discounts[String(days)]) || 0)))
    const finalCost = Math.max(0, Math.round((gross * (100 - discountPct)) / 100))
    return { gross, discountPct, finalCost }
  }

  const selectedPrice = calcPrice(durationDays)
  const totalCost = selectedPrice.finalCost
  const totalTarget = baseTarget * durationDays
  const insufficientBalance = totalCost > 0 && balance < totalCost

  async function refresh() {
    const [nextAds, nextConfig, nextBalance] = await Promise.all([
      getMyAds(),
      getAdPackageConfig(),
      getCurrentWalletBalance(),
    ])
    setAds(nextAds)
    setBaseCost(nextConfig.baseCostPerDay)
    setBaseTarget(nextConfig.baseImpressionsPerDay)
    setDiscounts(nextConfig.discounts ?? {})
    setBalance(nextBalance)
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const res = await createTextAd({ title, body, targetUrl, placement, durationDays })
      setTitle('')
      setBody('')
      setTargetUrl('')
      await refresh()
      setMsg(
        res.cost > 0
          ? `Iklan ${durationLabel(res.durationDays)} (target ${res.targetImpressions.toLocaleString('id-ID')} tayangan) diajukan. Biaya ${rupiah(res.cost)} dipotong dan menunggu konfirmasi admin.`
          : `Iklan ${durationLabel(res.durationDays)} diajukan dan menunggu konfirmasi admin.`,
      )
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal memasang iklan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveEdit(e: FormEvent, ad: TextAdItem) {
    e.preventDefault()
    setEditBusy(true)
    setMsg('')
    try {
      const res = await updateMyTextAd({
        adId: ad.id,
        title: editTitle,
        body: editBody,
        targetUrl: editUrl,
        placement: editPlacement,
      })
      setEditingId(null)
      await refresh()
      const left = Math.max(0, MAX_AD_EDITS - res.editCount)
      setMsg(`Iklan berhasil diperbarui (sisa kuota edit: ${left}/${MAX_AD_EDITS}). Waktu tayang tetap melanjutkan jadwal yang sudah ada.`)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal memperbarui iklan.')
    } finally {
      setEditBusy(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Pasang Iklan Teks</h1>
            <p>Pilih durasi tayang (1 hari hingga 1 bulan). Biaya dipotong dari saldo Rupiah dan iklan tayang setelah dikonfirmasi admin. Jika durasi habis sebelum target tayangan tercapai, sisa saldo otomatis dikembalikan.</p>
          </div>
          <div className="hc-balance-pill">
            <Wallet size={18} />
            <span>{rupiah(balance)}</span>
          </div>
        </header>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <Link
            href="/groups/manage"
            className="hc-btn-small hc-promo-cta"
            style={{ textDecoration: 'none' }}
          >
            <Users size={14} /> Iklankan Grup
          </Link>
          <Link
            href="/community/manage"
            className="hc-btn-small hc-promo-cta"
            style={{ textDecoration: 'none' }}
          >
            <Flag size={14} /> Iklankan FP
          </Link>
        </div>

        {msg && <div className="hc-alert">{msg}</div>}

        <form className="hc-card hc-field-stack" onSubmit={(e) => void handleCreate(e)}>
          <h3><Megaphone size={16} /> Buat Iklan Baru</h3>
          <label>Judul iklan<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required /></label>
          <label>Teks iklan<input value={body} onChange={(e) => setBody(e.target.value)} maxLength={220} required /></label>
          <label>Tautan tujuan (opsional, https://...)<input type="url" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://contoh.com" /></label>
          <label>Lokasi tampil
            <select value={placement} onChange={(e) => setPlacement(e.target.value as 'personal' | 'group' | 'fanspage' | 'all')}>
              <option value="all">Semua (Pribadi, Grup & Fans Page)</option>
              <option value="personal">Halaman Pribadi / Chat</option>
              <option value="group">Grup</option>
              <option value="fanspage">Fans Page / Komunitas</option>
            </select>
          </label>
          <label>Pilih Durasi & Target Tayangan
            <select value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))}>
              {DURATIONS.map((d) => {
                const p = calcPrice(d.days)
                const priceText = p.finalCost > 0
                  ? `${rupiah(p.finalCost)}${p.discountPct > 0 ? ` (Diskon ${p.discountPct}%)` : ''}`
                  : 'Gratis'
                return (
                  <option key={d.days} value={d.days}>
                    {d.label} — {priceText} (target {(baseTarget * d.days).toLocaleString('id-ID')} tayangan)
                  </option>
                )
              })}
            </select>
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <small className="hc-muted" style={{ fontWeight: 600 }}>Pratinjau Iklan</small>
            <AdPreviewBanner title={title} body={body} targetUrl={targetUrl} />
          </div>

          <div className="hc-muted" style={{ fontSize: 13 }}>
            Ringkasan: <strong>{durationLabel(durationDays)}</strong> · Target <strong>{totalTarget.toLocaleString('id-ID')} tayangan</strong> · Biaya{' '}
            {selectedPrice.discountPct > 0 && selectedPrice.gross > 0 && (
              <span style={{ textDecoration: 'line-through', marginRight: 4 }}>{rupiah(selectedPrice.gross)}</span>
            )}
            <strong>{totalCost > 0 ? rupiah(totalCost) : 'Gratis'}</strong>
            {selectedPrice.discountPct > 0 && (
              <span style={{ color: 'var(--primary)', marginLeft: 4 }}>(Diskon {selectedPrice.discountPct}%)</span>
            )}
            {insufficientBalance && (
              <> · Saldo koin tidak cukup. <Link href="/wallet" style={{ textDecoration: 'underline' }}>Top up koin di Dompet</Link></>
            )}
          </div>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy || insufficientBalance}>
            {totalCost > 0 ? `Ajukan Iklan (${rupiah(totalCost)})` : 'Ajukan Iklan'}
          </button>
        </form>

        <div className="hc-card">
          <h3>Iklan Saya ({ads.length})</h3>
          {ads.length === 0 ? (
            <p className="hc-muted">Belum ada iklan terpasang.</p>
          ) : (
            <ul className="hc-list">
              {ads.map((ad) => {
                const progress = ad.targetImpressions > 0
                  ? Math.min(100, Math.round((ad.impressions / ad.targetImpressions) * 100))
                  : 0
                const usedEdits = ad.editCount ?? 0
                const remainingEdits = Math.max(0, MAX_AD_EDITS - usedEdits)
                const canEdit = ['pending', 'active', 'paused'].includes(ad.status) && remainingEdits > 0
                const isEditing = editingId === ad.id

                return (
                  <li key={ad.id} className="hc-list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                    {isEditing ? (
                      <form className="hc-field-stack" onSubmit={(e) => void handleSaveEdit(e, ad)}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ fontSize: 13 }}>Edit Iklan (sisa kuota: {remainingEdits}/{MAX_AD_EDITS})</strong>
                          <button type="button" className="hc-btn-small" onClick={cancelEdit}>
                            <X size={13} /> Batal
                          </button>
                        </div>
                        <label>Judul iklan<input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={80} required /></label>
                        <label>Teks iklan<input value={editBody} onChange={(e) => setEditBody(e.target.value)} maxLength={220} required /></label>
                        <label>Tautan tujuan (opsional, https://...)<input type="url" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} placeholder="https://contoh.com" /></label>
                        <label>Lokasi tampil
                          <select value={editPlacement} onChange={(e) => setEditPlacement(e.target.value as 'personal' | 'group' | 'fanspage' | 'all')}>
                            <option value="all">Semua (Pribadi, Grup & Fans Page)</option>
                            <option value="personal">Halaman Pribadi / Chat</option>
                            <option value="group">Grup</option>
                            <option value="fanspage">Fans Page / Komunitas</option>
                          </select>
                        </label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <small className="hc-muted" style={{ fontWeight: 600 }}>Pratinjau Perubahan</small>
                          <AdPreviewBanner title={editTitle} body={editBody} targetUrl={editUrl} />
                        </div>
                        <small className="hc-muted">
                          Waktu tayang dan target tayangan tidak berubah (melanjutkan sisa waktu yang sudah ada: <strong>{remainingTimeLabel(ad)}</strong>).
                        </small>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button type="submit" className="hc-btn-primary" disabled={editBusy}>
                            <Save size={14} /> {editBusy ? 'Menyimpan…' : 'Simpan Perubahan'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong>{ad.title}</strong>
                            <div className="hc-muted">{ad.body}</div>
                            <div className="hc-muted" style={{ fontSize: 12 }}>
                              {PLACEMENT_LABEL[ad.placement] ?? ad.placement} · Durasi: {durationLabel(ad.durationDays)} · Biaya: {ad.cost > 0 ? rupiah(ad.cost) : 'Gratis'} · Edit: {usedEdits}/{MAX_AD_EDITS}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 4, fontSize: 12 }}>
                              <span>Status: <strong>{STATUS_LABEL[ad.status] ?? ad.status}</strong></span>
                              <span><Eye size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> {ad.impressions.toLocaleString('id-ID')} / {ad.targetImpressions.toLocaleString('id-ID')} tayangan ({progress}%)</span>
                              <span><Clock size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> {remainingTimeLabel(ad)}</span>
                            </div>
                          </div>
                          <div className="hc-row-actions" style={{ flexWrap: 'wrap' }}>
                            {canEdit && (
                              <button
                                type="button"
                                className="hc-btn-small"
                                onClick={() => startEdit(ad)}
                                title={`Edit iklan (sisa ${remainingEdits}x)`}
                              >
                                <Pencil size={13} /> Edit ({remainingEdits})
                              </button>
                            )}
                            {['pending', 'active', 'paused'].includes(ad.status) && remainingEdits === 0 && (
                              <span className="hc-pill">Batas edit 3/3</span>
                            )}
                            {(ad.status === 'active' || ad.status === 'paused') && (
                              <button
                                type="button"
                                className="hc-btn-small"
                                onClick={async () => {
                                  setMsg('')
                                  try {
                                    await toggleAdStatus(ad.id)
                                    await refresh()
                                  } catch (err) {
                                    setMsg(err instanceof Error ? err.message : 'Gagal mengubah status iklan.')
                                  }
                                }}
                              >
                                {ad.status === 'active' ? <><Pause size={13} /> Jeda</> : <><Play size={13} /> Aktifkan</>}
                              </button>
                            )}
                            <button
                              type="button"
                              className="hc-icon-danger"
                              onClick={async () => {
                                setMsg('')
                                try {
                                  await deleteTextAd(ad.id)
                                  await refresh()
                                  setMsg(ad.status === 'pending' && ad.cost > 0 ? `Iklan dibatalkan dan koin ${rupiah(ad.cost)} dikembalikan.` : 'Iklan dihapus.')
                                } catch (err) {
                                  setMsg(err instanceof Error ? err.message : 'Gagal menghapus iklan.')
                                }
                              }}
                              aria-label={ad.status === 'pending' ? 'Batalkan iklan' : 'Hapus iklan'}
                              title={ad.status === 'pending' ? 'Batalkan & kembalikan koin' : 'Hapus iklan'}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>

                        <AdPreviewBanner title={ad.title} body={ad.body} targetUrl={ad.targetUrl} />

                        <div style={{ width: '100%', height: 6, borderRadius: 999, background: '#e5e7eb', overflow: 'hidden' }}>
                          <div style={{ width: `${progress}%`, height: '100%', background: ad.status === 'completed' ? '#6b7280' : 'var(--primary)' }} />
                        </div>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}
