'use client'

import { type FormEvent, useState } from 'react'
import Link from 'next/link'
import { Clock, Eye, Megaphone, Pause, Play, Trash2, Wallet } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  createTextAd,
  deleteTextAd,
  getAdPackageConfig,
  getCurrentWalletBalance,
  getMyAds,
  toggleAdStatus,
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

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function durationLabel(days: number) {
  return DURATIONS.find((d) => d.days === days)?.label ?? `${days} Hari`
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
          ? `Iklan ${durationLabel(res.durationDays)} (target ${res.targetImpressions.toLocaleString('id-ID')} tayangan) diajukan. Saldo ${rupiah(res.cost)} dipotong dan menunggu konfirmasi admin.`
          : `Iklan ${durationLabel(res.durationDays)} diajukan dan menunggu konfirmasi admin.`,
      )
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal memasang iklan.')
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
            <h1>Pasang Iklan Teks</h1>
            <p>Pilih durasi tayang (1 hari hingga 1 bulan). Biaya dipotong dari saldo dompet dan iklan tayang setelah dikonfirmasi admin.</p>
          </div>
          <div className="hc-balance-pill">
            <Wallet size={18} />
            <span>{rupiah(balance)}</span>
          </div>
        </header>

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
          <div className="hc-muted" style={{ fontSize: 13 }}>
            Ringkasan: <strong>{durationLabel(durationDays)}</strong> · Target <strong>{totalTarget.toLocaleString('id-ID')} tayangan</strong> · Biaya{' '}
            {selectedPrice.discountPct > 0 && selectedPrice.gross > 0 && (
              <span style={{ textDecoration: 'line-through', marginRight: 4 }}>{rupiah(selectedPrice.gross)}</span>
            )}
            <strong>{totalCost > 0 ? rupiah(totalCost) : 'Gratis'}</strong>
            {selectedPrice.discountPct > 0 && (
              <span style={{ color: '#0f766e', marginLeft: 4 }}>(Diskon {selectedPrice.discountPct}%)</span>
            )}
            {insufficientBalance && (
              <> · Saldo tidak cukup. <Link href="/wallet" style={{ textDecoration: 'underline' }}>Isi saldo di Dompet</Link></>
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
                return (
                  <li key={ad.id} className="hc-list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <strong>{ad.title}</strong>
                        <div className="hc-muted">{ad.body}</div>
                        <div className="hc-muted" style={{ fontSize: 12 }}>
                          {PLACEMENT_LABEL[ad.placement] ?? ad.placement} · Durasi: {durationLabel(ad.durationDays)} · Biaya: {ad.cost > 0 ? rupiah(ad.cost) : 'Gratis'}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 4, fontSize: 12 }}>
                          <span>Status: <strong>{STATUS_LABEL[ad.status] ?? ad.status}</strong></span>
                          <span><Eye size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> {ad.impressions.toLocaleString('id-ID')} / {ad.targetImpressions.toLocaleString('id-ID')} tayangan ({progress}%)</span>
                          <span><Clock size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> {remainingTimeLabel(ad)}</span>
                        </div>
                      </div>
                      <div className="hc-row-actions">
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
                              setMsg(ad.status === 'pending' && ad.cost > 0 ? `Iklan dibatalkan dan saldo ${rupiah(ad.cost)} dikembalikan.` : 'Iklan dihapus.')
                            } catch (err) {
                              setMsg(err instanceof Error ? err.message : 'Gagal menghapus iklan.')
                            }
                          }}
                          aria-label={ad.status === 'pending' ? 'Batalkan iklan' : 'Hapus iklan'}
                          title={ad.status === 'pending' ? 'Batalkan & kembalikan saldo' : 'Hapus iklan'}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                    <div style={{ width: '100%', height: 6, borderRadius: 999, background: '#e5e7eb', overflow: 'hidden' }}>
                      <div style={{ width: `${progress}%`, height: '100%', background: ad.status === 'completed' ? '#6b7280' : '#108b78' }} />
                    </div>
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
