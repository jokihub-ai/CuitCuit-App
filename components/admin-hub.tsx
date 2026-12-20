'use client'

import { type FormEvent, useState } from 'react'
import { Check, ShieldCheck, Trash2, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  deleteTextAd,
  getAdminOverview,
  reviewWalletTransaction,
} from '@/app/actions/features'
import { updateExtendedAdminRates } from '@/app/actions/upgrades'

type AdminData = Awaited<ReturnType<typeof getAdminOverview>>

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function AdminHub({ initial, initialExtRates }: { initial: AdminData; initialExtRates: { dailyLogin: number; groupPerActiveMember: number; pagePer1kViews: number } }) {
  const [data, setData] = useState(initial)
  const [dailyLogin, setDailyLogin] = useState(String(initialExtRates.dailyLogin))
  const [groupPerActiveMember, setGroupPerActiveMember] = useState(String(initialExtRates.groupPerActiveMember))
  const [pagePer1kViews, setPagePer1kViews] = useState(String(initialExtRates.pagePer1kViews))
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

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
      })
      await refresh()
      setMsg('Nominal komisi berhasil diperbarui.')
    } catch {
      setMsg('Gagal memperbarui komisi.')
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
            <p>Atur komisi harian/grup/fanspage, proses deposit & penarikan, serta moderasi iklan teks.</p>
          </div>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        <form className="hc-card hc-field-stack" onSubmit={(e) => void saveRates(e)}>
          <h3>Pengaturan Komisi (Rp / hari)</h3>
          <label>Komisi Login Harian<input type="number" min={0} value={dailyLogin} onChange={(e) => setDailyLogin(e.target.value)} /></label>
          <label>Komisi Grup per Anggota Aktif (default Rp 100)<input type="number" min={0} value={groupPerActiveMember} onChange={(e) => setGroupPerActiveMember(e.target.value)} /></label>
          <label>Komisi Halaman per 1.000 Views (ala YouTube)<input type="number" min={0} value={pagePer1kViews} onChange={(e) => setPagePer1kViews(e.target.value)} /></label>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Simpan Komisi</button>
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
          <h3>Moderasi Iklan Teks ({data.ads.length})</h3>
          {data.ads.length === 0 ? (
            <p className="hc-muted">Belum ada iklan.</p>
          ) : (
            <ul className="hc-list">
              {data.ads.map((ad) => (
                <li key={ad.id} className="hc-list-row">
                  <div>
                    <strong>{ad.title}</strong>
                    <div className="hc-muted">{ad.body} · ({ad.placement}, {ad.status})</div>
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
