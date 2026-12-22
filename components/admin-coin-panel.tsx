'use client'

import { useEffect, useState } from 'react'
import { Check, Coins, Plus, Trash2, X } from 'lucide-react'
import {
  getAdminCoinData,
  reviewCoinTransaction,
  updateConversionConfig,
  type CoinTransaction,
  type ConversionBonusTier,
} from '@/app/actions/coins'

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function txTitle(t: CoinTransaction) {
  if (t.type === 'deposit_coin') return `Deposit Koin · +${Math.abs(t.coins).toLocaleString('id-ID')} Koin (${rupiah(t.amountIdr)})`
  if (t.type === 'convert_to_idr') return `Konversi Koin → Rupiah · ${Math.abs(t.coins).toLocaleString('id-ID')} Koin → ${rupiah(t.amountIdr)}`
  if (t.type === 'convert_to_coin') {
    const bonusText = t.discountPercent > 0 ? ` (Bonus ${t.discountPercent}%)` : ''
    return `Konversi Rupiah → Koin · ${rupiah(t.amountIdr)} → +${Math.abs(t.coins).toLocaleString('id-ID')} Koin${bonusText}`
  }
  if (t.type === 'gift_coin_out') return `Kirim Gift · ${Math.abs(t.coins).toLocaleString('id-ID')} Koin`
  if (t.type === 'gift_coin_in') return `Terima Gift · +${Math.abs(t.coins).toLocaleString('id-ID')} Koin`
  if (t.type === 'daily_login_coin') return `Bonus Login Harian · +${Math.abs(t.coins).toLocaleString('id-ID')} Koin`
  if (t.type === 'group_commission_coin') return `${t.packageName || 'Komisi Grup'} · +${Math.abs(t.coins).toLocaleString('id-ID')} Koin`
  if (t.type === 'page_commission_coin') return `${t.packageName || 'Komisi Halaman / FP'} · +${Math.abs(t.coins).toLocaleString('id-ID')} Koin`
  return `Penarikan Koin · ${Math.abs(t.coins).toLocaleString('id-ID')} Koin → Transfer ${rupiah(t.amountIdr)}`
}

function getStatusBadge(status: string) {
  const s = status.toLowerCase()
  if (s === 'completed') return { label: 'Selesai', bg: '#dcfce7', color: '#166534', border: '#86efac' }
  if (s === 'rejected' || s === 'cancelled') return { label: 'Batal / Ditolak', bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' }
  return { label: 'Pending', bg: '#fef3c7', color: '#92400e', border: '#fcd34d' }
}

function formatTxTime(value?: string | Date | null): string {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

export function AdminCoinPanel() {
  const [pendingTx, setPendingTx] = useState<CoinTransaction[]>([])
  const [recentTx, setRecentTx] = useState<CoinTransaction[]>([])
  const [buyRate, setBuyRate] = useState(10)
  const [sellRate, setSellRate] = useState(10)
  const [buyRateInput, setBuyRateInput] = useState('10')
  const [sellRateInput, setSellRateInput] = useState('10')
  const [minGiftCoins, setMinGiftCoins] = useState(2)
  const [minGiftCoinsInput, setMinGiftCoinsInput] = useState('2')
  const [tiers, setTiers] = useState<ConversionBonusTier[]>([
    { minIdr: 25000, bonusPercent: 5 },
    { minIdr: 50000, bonusPercent: 10 },
    { minIdr: 100000, bonusPercent: 15 },
  ])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function refresh() {
    const res = await getAdminCoinData()
    setPendingTx(res.pendingTransactions)
    setRecentTx(res.recentTransactions)
    setBuyRate(res.idrToCoinRate)
    setSellRate(res.coinToIdrRate)
    setBuyRateInput(String(res.idrToCoinRate))
    setSellRateInput(String(res.coinToIdrRate))
    setMinGiftCoins(res.minGiftCoins)
    setMinGiftCoinsInput(String(res.minGiftCoins))
    setTiers(res.bonusTiers)
  }

  useEffect(() => {
    void refresh().catch((e) => setMsg(e instanceof Error ? e.message : 'Gagal memuat data koin.'))
  }, [])

  function updateTier(index: number, patch: Partial<ConversionBonusTier>) {
    setTiers((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)))
  }

  function addTier() {
    const lastMin = tiers.length > 0 ? Math.max(...tiers.map((t) => t.minIdr)) : 0
    setTiers((prev) => [...prev, { minIdr: lastMin + 25000, bonusPercent: 5 }])
  }

  function removeTier(index: number) {
    setTiers((prev) => prev.filter((_, i) => i !== index))
  }

  return (
    <div className="hc-stack">
      {msg && <div className="hc-alert">{msg}</div>}

      <form
        className="hc-card hc-field-stack"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setMsg('')
          try {
            const res = await updateConversionConfig({
              idrToCoinRate: Number(buyRateInput),
              coinToIdrRate: Number(sellRateInput),
              bonusTiers: tiers,
              minGiftCoins: Number(minGiftCoinsInput),
            })
            setBuyRate(res.idrToCoinRate)
            setSellRate(res.coinToIdrRate)
            setBuyRateInput(String(res.idrToCoinRate))
            setSellRateInput(String(res.coinToIdrRate))
            setMinGiftCoins(res.minGiftCoins)
            setMinGiftCoinsInput(String(res.minGiftCoins))
            setTiers(res.bonusTiers)
            setMsg(
              `Kurs & bonus berhasil disimpan: Rupiah→Koin ${rupiah(res.idrToCoinRate)} / Koin · Koin→Rupiah ${rupiah(res.coinToIdrRate)} / Koin · ${res.bonusTiers.length} tier bonus.`,
            )
          } catch (err) {
            setMsg(err instanceof Error ? err.message : 'Gagal menyimpan kurs & bonus konversi.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <h3><Coins size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Kurs Konversi &amp; Bonus Koin</h3>
        <p className="hc-muted" style={{ margin: 0 }}>
          <strong>Deposit</strong>, <strong>Iklan Teks</strong>, <strong>Iklan Grup</strong>, dan <strong>Iklan FP</strong> menggunakan saldo <strong>Rupiah</strong>.
          Saldo <strong>Koin</strong> digunakan khusus untuk <strong>Gift</strong>. Atur kurs konversi dua arah dan bonus nominal tertentu di bawah.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <label>
            Kurs Rupiah → Koin (Rp per 1 Koin)
            <input
              type="number"
              min={1}
              max={1000000}
              value={buyRateInput}
              onChange={(e) => setBuyRateInput(e.target.value)}
              required
            />
          </label>
          <label>
            Kurs Koin → Rupiah (Rp per 1 Koin)
            <input
              type="number"
              min={1}
              max={1000000}
              value={sellRateInput}
              onChange={(e) => setSellRateInput(e.target.value)}
              required
            />
          </label>
          <label>
            Minimal Kirim Gift (Koin, default 2)
            <input
              type="number"
              min={1}
              max={1000000}
              value={minGiftCoinsInput}
              onChange={(e) => setMinGiftCoinsInput(e.target.value)}
              required
            />
          </label>
        </div>

        <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'rgba(15, 118, 110, 0.06)', border: '1px solid var(--border, #e2e8f0)' }}>
          Aktif: <strong>Rupiah → Koin: {rupiah(buyRate)}/Koin</strong> · <strong>Koin → Rupiah: {rupiah(sellRate)}/Koin</strong> · <strong>Min. Gift: {minGiftCoins.toLocaleString('id-ID')} Koin</strong>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>Bonus Konversi Rupiah → Koin</strong>
            <button type="button" className="hc-btn-small" onClick={addTier}>
              <Plus size={13} /> Tambah Tier Bonus
            </button>
          </div>
          {tiers.length === 0 ? (
            <p className="hc-muted" style={{ margin: 0, fontSize: 12 }}>
              Belum ada tier bonus. Klik <strong>Tambah Tier Bonus</strong> untuk memberi bonus persentase pada nominal konversi tertentu.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {tiers.map((tier, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 140px auto',
                    gap: 8,
                    alignItems: 'end',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--background)',
                  }}
                >
                  <label style={{ margin: 0 }}>
                    Minimal Konversi (Rp)
                    <input
                      type="number"
                      min={100}
                      value={tier.minIdr}
                      onChange={(e) => updateTier(idx, { minIdr: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                      required
                    />
                  </label>
                  <label style={{ margin: 0 }}>
                    Bonus (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={tier.bonusPercent}
                      onChange={(e) => updateTier(idx, { bonusPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                      required
                    />
                  </label>
                  <button
                    type="button"
                    className="hc-icon-danger"
                    onClick={() => removeTier(idx)}
                    aria-label="Hapus tier bonus"
                    style={{ marginBottom: 4 }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>
          <Check size={14} /> Simpan Kurs &amp; Bonus
        </button>
      </form>

      {pendingTx.length > 0 && (
        <div className="hc-card">
          <h3>Antrean Transaksi Koin Lama ({pendingTx.length})</h3>
          <ul className="hc-list">
            {pendingTx.map((t) => (
              <li key={t.id} className="hc-list-row">
                <div>
                  <strong>{txTitle(t)}</strong>
                  <div className="hc-muted">
                    {t.userName} ({t.userEmail}) · {t.method} {t.destination ? `→ ${t.destination}` : ''}
                  </div>
                  {t.note && <div className="hc-muted">Catatan: {t.note}</div>}
                </div>
                <div className="hc-row-actions">
                  <button
                    type="button"
                    className="hc-btn-small"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      setMsg('')
                      try {
                        await reviewCoinTransaction(t.id, 'approve')
                        await refresh()
                        setMsg(
                          t.type === 'deposit_coin'
                            ? `Deposit disetujui: ${Math.abs(t.coins).toLocaleString('id-ID')} koin ditambahkan.`
                            : `Penarikan disetujui: pastikan sudah transfer manual ${rupiah(t.amountIdr)}.`,
                        )
                      } catch (err) {
                        setMsg(err instanceof Error ? err.message : 'Gagal memproses transaksi.')
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    <Check size={14} /> Setujui
                  </button>
                  <button
                    type="button"
                    className="hc-icon-danger"
                    disabled={busy}
                    aria-label="Tolak"
                    onClick={async () => {
                      setBusy(true)
                      setMsg('')
                      try {
                        await reviewCoinTransaction(t.id, 'reject')
                        await refresh()
                        setMsg(
                          t.type === 'withdraw_coin'
                            ? 'Penarikan ditolak dan koin dikembalikan ke pengguna.'
                            : 'Deposit ditolak.',
                        )
                      } catch (err) {
                        setMsg(err instanceof Error ? err.message : 'Gagal menolak transaksi.')
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {recentTx.length > 0 && (
        <div className="hc-card">
          <h3>Riwayat Konversi &amp; Transaksi Koin ({recentTx.length})</h3>
          <ul className="hc-list">
            {recentTx.slice(0, 20).map((t) => {
              const sm = getStatusBadge(t.status)
              const isPos = t.coins >= 0
              return (
                <li key={t.id} className="hc-list-row">
                  <div>
                    <strong>{txTitle(t)}</strong>
                    <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <span>{t.userName} · {t.method}</span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: sm.bg,
                          color: sm.color,
                          border: `1px solid ${sm.border}`,
                        }}
                      >
                        {sm.label}
                      </span>
                      {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
                    </div>
                  </div>
                  <span className={isPos ? 'hc-amt-pos' : 'hc-amt-neg'}>
                    {isPos ? '+' : ''}{t.coins.toLocaleString('id-ID')} Koin
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
