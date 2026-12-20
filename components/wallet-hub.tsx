'use client'

import { type FormEvent, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Gift, Send, Sparkles, Wallet } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import {
  claimDailyLoginCommission,
  claimGroupCommission,
  claimPageCommission,
  getWalletOverview,
  requestDeposit,
  requestWithdraw,
  sendTransferOrGift,
} from '@/app/actions/features'

type WalletData = Awaited<ReturnType<typeof getWalletOverview>>

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function WalletHub({ initial }: { initial: WalletData }) {
  const [data, setData] = useState(initial)
  const [tab, setTab] = useState<'commission' | 'deposit' | 'withdraw' | 'transfer'>('commission')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const [depAmount, setDepAmount] = useState('')
  const [depMethod, setDepMethod] = useState('Transfer Bank / QRIS')
  const [depNote, setDepNote] = useState('')

  const [wdAmount, setWdAmount] = useState('')
  const [wdMethod, setWdMethod] = useState('BCA / BRI / Mandiri / DANA / OVO')
  const [wdDest, setWdDest] = useState('')

  const [tfEmail, setTfEmail] = useState('')
  const [tfAmount, setTfAmount] = useState('')
  const [tfKind, setTfKind] = useState<'transfer' | 'gift'>('gift')
  const [tfGift, setTfGift] = useState('Kopi')
  const [tfNote, setTfNote] = useState('')

  async function refresh() {
    setData(await getWalletOverview())
  }

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setMsg('')
    try {
      const okMsg = await action()
      await refresh()
      setMsg(okMsg)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Operasi gagal.')
    } finally {
      setBusy(false)
    }
  }

  function handleDeposit(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      await requestDeposit({ amount: Number(depAmount), method: depMethod, note: depNote })
      setDepAmount('')
      setDepNote('')
      return 'Permintaan deposit dikirim dan menunggu persetujuan admin.'
    })
  }

  function handleWithdraw(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      await requestWithdraw({ amount: Number(wdAmount), method: wdMethod, destination: wdDest })
      setWdAmount('')
      setWdDest('')
      return 'Permintaan penarikan dikirim dan menunggu proses admin.'
    })
  }

  function handleTransfer(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      const res = await sendTransferOrGift({
        recipientEmail: tfEmail,
        amount: Number(tfAmount),
        kind: tfKind,
        giftLabel: tfGift,
        note: tfNote,
      })
      setTfAmount('')
      setTfNote('')
      return `Berhasil mengirim ${tfKind === 'gift' ? `gift ${tfGift}` : 'transfer'} ke ${res.recipientName}.`
    })
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Dompet & Komisi</h1>
            <p>Klaim komisi harian, kelola deposit/penarikan, serta kirim transfer atau gift antar pengguna.</p>
          </div>
          <div className="hc-balance-pill">
            <Wallet size={18} />
            <span>{rupiah(data.balance)}</span>
          </div>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        <div className="hc-tabs">
          <button type="button" className={tab === 'commission' ? 'is-active' : ''} onClick={() => setTab('commission')}><Sparkles size={14} /> Komisi</button>
          <button type="button" className={tab === 'deposit' ? 'is-active' : ''} onClick={() => setTab('deposit')}><ArrowDownLeft size={14} /> Deposit</button>
          <button type="button" className={tab === 'withdraw' ? 'is-active' : ''} onClick={() => setTab('withdraw')}><ArrowUpRight size={14} /> Penarikan</button>
          <button type="button" className={tab === 'transfer' ? 'is-active' : ''} onClick={() => setTab('transfer')}><Gift size={14} /> Transfer / Gift</button>
        </div>

        {tab === 'commission' && (
          <div className="hc-stack">
            <div className="hc-card hc-list-row">
              <div>
                <strong>Komisi Login Harian</strong>
                <div className="hc-muted">Nominal diatur admin: {rupiah(data.rates.dailyLogin)} / hari</div>
              </div>
              <button
                type="button"
                className="hc-btn-primary"
                disabled={busy || data.loginClaimedToday || data.rates.dailyLogin <= 0}
                onClick={() => void run(async () => {
                  const res = await claimDailyLoginCommission()
                  return `Berhasil klaim komisi login ${rupiah(res.amount)}.`
                })}
              >
                {data.loginClaimedToday ? 'Sudah Diklaim' : 'Klaim Sekarang'}
              </button>
            </div>

            <div className="hc-card">
              <h3>Komisi Grup Aktif ({rupiah(data.rates.activeGroup)} / hari)</h3>
              {data.groups.length === 0 ? (
                <p className="hc-muted">Buat grup terlebih dahulu untuk memperoleh komisi grup aktif.</p>
              ) : (
                <ul className="hc-list">
                  {data.groups.map((g) => (
                    <li key={g.id} className="hc-list-row">
                      <span>{g.name}</span>
                      <button
                        type="button"
                        className="hc-btn-small"
                        disabled={busy || g.claimedToday}
                        onClick={() => void run(async () => {
                          const res = await claimGroupCommission(g.id)
                          return `Komisi grup ${g.name} cair: ${rupiah(res.amount)}.`
                        })}
                      >
                        {g.claimedToday ? 'Sudah Diklaim' : 'Klaim'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="hc-card">
              <h3>Komisi Halaman / Fans Page Aktif ({rupiah(data.rates.activePage)} / hari)</h3>
              {data.pages.length === 0 ? (
                <p className="hc-muted">Buat halaman / fans page terlebih dahulu di menu Halaman.</p>
              ) : (
                <ul className="hc-list">
                  {data.pages.map((p) => (
                    <li key={p.id} className="hc-list-row">
                      <span>{p.name} (@{p.slug})</span>
                      <button
                        type="button"
                        className="hc-btn-small"
                        disabled={busy || p.claimedToday}
                        onClick={() => void run(async () => {
                          const res = await claimPageCommission(p.id)
                          return `Komisi fans page ${p.name} cair: ${rupiah(res.amount)}.`
                        })}
                      >
                        {p.claimedToday ? 'Sudah Diklaim' : 'Klaim'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === 'deposit' && (
          <form className="hc-card hc-field-stack" onSubmit={handleDeposit}>
            <h3>Ajukan Deposit</h3>
            <label>Nominal (min. Rp1.000)<input type="number" min={1000} value={depAmount} onChange={(e) => setDepAmount(e.target.value)} required /></label>
            <label>Metode pembayaran<input value={depMethod} onChange={(e) => setDepMethod(e.target.value)} required /></label>
            <label>Catatan / Nomor referensi<input placeholder="Opsional" value={depNote} onChange={(e) => setDepNote(e.target.value)} /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>Kirim Permintaan Deposit</button>
          </form>
        )}

        {tab === 'withdraw' && (
          <form className="hc-card hc-field-stack" onSubmit={handleWithdraw}>
            <h3>Ajukan Penarikan</h3>
            <label>Nominal (min. Rp10.000)<input type="number" min={10000} value={wdAmount} onChange={(e) => setWdAmount(e.target.value)} required /></label>
            <label>Bank / E-Wallet<input value={wdMethod} onChange={(e) => setWdMethod(e.target.value)} required /></label>
            <label>Nomor rekening / e-wallet & nama pemilik<input value={wdDest} onChange={(e) => setWdDest(e.target.value)} required /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>Kirim Permintaan Penarikan</button>
          </form>
        )}

        {tab === 'transfer' && (
          <form className="hc-card hc-field-stack" onSubmit={handleTransfer}>
            <h3>Transfer Antar Pengguna / Gift</h3>
            <label>Jenis
              <select value={tfKind} onChange={(e) => setTfKind(e.target.value as 'transfer' | 'gift')}>
                <option value="gift">Gift Spesial</option>
                <option value="transfer">Transfer Saldo</option>
              </select>
            </label>
            {tfKind === 'gift' && (
              <label>Pilih Gift
                <select value={tfGift} onChange={(e) => setTfGift(e.target.value)}>
                  <option value="Kopi">Kopi ☕</option>
                  <option value="Bunga">Bunga 🌹</option>
                  <option value="Bintang">Bintang ⭐</option>
                  <option value="Mahkota">Mahkota 👑</option>
                </select>
              </label>
            )}
            <label>Email pengguna penerima<input type="email" value={tfEmail} onChange={(e) => setTfEmail(e.target.value)} required /></label>
            <label>Nominal (min. Rp100)<input type="number" min={100} value={tfAmount} onChange={(e) => setTfAmount(e.target.value)} required /></label>
            <label>Pesan (opsional)<input value={tfNote} onChange={(e) => setTfNote(e.target.value)} /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}><Send size={15} /> Kirim Sekarang</button>
          </form>
        )}

        <div className="hc-card">
          <h3>Riwayat Transaksi Terbaru</h3>
          {data.transactions.length === 0 ? (
            <p className="hc-muted">Belum ada transaksi.</p>
          ) : (
            <ul className="hc-list">
              {data.transactions.map((t) => (
                <li key={t.id} className="hc-list-row">
                  <div>
                    <strong>{t.note || t.type}</strong>
                    <div className="hc-muted">{t.method ? `${t.method} · ` : ''}Status: {t.status}</div>
                  </div>
                  <span className={t.amount >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                    {t.amount >= 0 ? '+' : ''}{rupiah(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}
