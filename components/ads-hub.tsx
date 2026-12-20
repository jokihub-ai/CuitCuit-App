'use client'

import { type FormEvent, useState } from 'react'
import Link from 'next/link'
import { Megaphone, Pause, Play, Trash2, Wallet } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  createTextAd,
  deleteTextAd,
  getAdCost,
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
  active: 'Aktif',
  paused: 'Dijeda',
  rejected: 'Ditolak (Saldo Dikembalikan)',
}

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function AdsHub({
  initialAds,
  initialAdCost,
  initialBalance,
}: {
  initialAds: TextAdItem[]
  initialAdCost: number
  initialBalance: number
}) {
  const [ads, setAds] = useState(initialAds)
  const [adCost, setAdCost] = useState(initialAdCost)
  const [balance, setBalance] = useState(initialBalance)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [targetUrl, setTargetUrl] = useState('')
  const [placement, setPlacement] = useState<'personal' | 'group' | 'fanspage' | 'all'>('all')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const insufficientBalance = adCost > 0 && balance < adCost

  async function refresh() {
    const [nextAds, nextCost, nextBalance] = await Promise.all([
      getMyAds(),
      getAdCost(),
      getCurrentWalletBalance(),
    ])
    setAds(nextAds)
    setAdCost(nextCost)
    setBalance(nextBalance)
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const res = await createTextAd({ title, body, targetUrl, placement })
      setTitle('')
      setBody('')
      setTargetUrl('')
      await refresh()
      setMsg(
        res.cost > 0
          ? `Iklan diajukan dan saldo ${rupiah(res.cost)} telah dipotong. Menunggu konfirmasi admin sebelum ditayangkan.`
          : 'Iklan diajukan dan menunggu konfirmasi admin sebelum ditayangkan.',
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
            <p>Biaya iklan diatur oleh admin, dipotong dari saldo dompet, dan setiap iklan harus dikonfirmasi admin sebelum tayang.</p>
          </div>
          <div className="hc-balance-pill">
            <Wallet size={18} />
            <span>{rupiah(balance)}</span>
          </div>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        <form className="hc-card hc-field-stack" onSubmit={(e) => void handleCreate(e)}>
          <h3><Megaphone size={16} /> Buat Iklan Baru</h3>
          <div className="hc-muted">
            Biaya pasang iklan saat ini: <strong>{adCost > 0 ? rupiah(adCost) : 'Gratis'}</strong> ·{' '}
            {insufficientBalance ? (
              <span>Saldo tidak cukup. <Link href="/wallet" style={{ textDecoration: 'underline' }}>Isi saldo di Dompet</Link></span>
            ) : (
              <span>Saldo akan dipotong otomatis saat pengajuan. Jika ditolak admin, saldo dikembalikan.</span>
            )}
          </div>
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
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy || insufficientBalance}>
            {adCost > 0 ? `Ajukan Iklan (${rupiah(adCost)})` : 'Ajukan Iklan'}
          </button>
        </form>

        <div className="hc-card">
          <h3>Iklan Saya ({ads.length})</h3>
          {ads.length === 0 ? (
            <p className="hc-muted">Belum ada iklan terpasang.</p>
          ) : (
            <ul className="hc-list">
              {ads.map((ad) => (
                <li key={ad.id} className="hc-list-row">
                  <div>
                    <strong>{ad.title}</strong>
                    <div className="hc-muted">{ad.body}</div>
                    <div className="hc-muted">
                      {PLACEMENT_LABEL[ad.placement] ?? ad.placement} · Biaya: {ad.cost > 0 ? rupiah(ad.cost) : 'Gratis'} · Status: <strong>{STATUS_LABEL[ad.status] ?? ad.status}</strong>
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
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}
