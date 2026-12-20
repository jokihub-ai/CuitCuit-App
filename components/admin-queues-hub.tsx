'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Inbox, ShieldCheck, Trash2, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  deleteTextAd,
  getAdminOverview,
  reviewTextAd,
  reviewWalletTransaction,
} from '@/app/actions/features'

type AdminData = Awaited<ReturnType<typeof getAdminOverview>>

const AD_STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu Konfirmasi',
  active: 'Aktif',
  paused: 'Dijeda',
  completed: 'Selesai',
  rejected: 'Ditolak',
}

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function AdminQueuesHub({ initial }: { initial: AdminData }) {
  const [data, setData] = useState(initial)
  const [msg, setMsg] = useState('')

  const pendingAds = data.ads.filter((ad) => ad.status === 'pending')
  const reviewedAds = data.ads.filter((ad) => ad.status !== 'pending')

  async function refresh() {
    setData(await getAdminOverview())
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>
              <Inbox size={20} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
              Antrean & Daftar Iklan
            </h1>
            <p>Kelola persetujuan deposit, penarikan saldo, konfirmasi iklan baru, dan daftar iklan teks.</p>
          </div>
          <Link className="hc-btn-small" href="/admin">
            <ShieldCheck size={14} /> Pengaturan Admin
          </Link>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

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
                      onClick={async () => {
                        await reviewWalletTransaction(t.id, 'approve')
                        await refresh()
                        setMsg('Transaksi disetujui.')
                      }}
                    >
                      <Check size={14} /> Setujui
                    </button>
                    <button
                      type="button"
                      className="hc-icon-danger"
                      onClick={async () => {
                        await reviewWalletTransaction(t.id, 'reject')
                        await refresh()
                        setMsg('Transaksi ditolak.')
                      }}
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
                    <div className="hc-muted">
                      Pengiklan: {ad.ownerName} ({ad.ownerEmail}) · Lokasi: {ad.placement} · Durasi: {ad.durationDays} hari · Target: {ad.targetImpressions.toLocaleString('id-ID')} tayangan
                    </div>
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
                    onClick={async () => {
                      await deleteTextAd(ad.id)
                      await refresh()
                    }}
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
