'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Check, Coins, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  deleteCoinPackage,
  getAdminCoinData,
  reviewCoinTransaction,
  saveCoinPackage,
  toggleCoinPackageActive,
  updateCoinToIdrRate,
  type CoinPackage,
  type CoinTransaction,
} from '@/app/actions/coins'

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function AdminCoinPanel() {
  const [packages, setPackages] = useState<CoinPackage[]>([])
  const [pendingTx, setPendingTx] = useState<CoinTransaction[]>([])
  const [recentTx, setRecentTx] = useState<CoinTransaction[]>([])
  const [rate, setRate] = useState(10)
  const [rateInput, setRateInput] = useState('10')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const [editId, setEditId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [coins, setCoins] = useState('1000')
  const [priceIdr, setPriceIdr] = useState('10000')
  const [discountPercent, setDiscountPercent] = useState('0')
  const [sortOrder, setSortOrder] = useState('1')
  const [isActive, setIsActive] = useState(true)

  async function refresh() {
    const res = await getAdminCoinData()
    setPackages(res.packages)
    setPendingTx(res.pendingTransactions)
    setRecentTx(res.recentTransactions)
    setRate(res.coinToIdrRate)
    setRateInput(String(res.coinToIdrRate))
  }

  useEffect(() => {
    void refresh()
      .catch((e) => setMsg(e instanceof Error ? e.message : 'Gagal memuat data koin.'))
      .finally(() => setLoading(false))
  }, [])

  function startEdit(pkg: CoinPackage) {
    setEditId(pkg.id)
    setName(pkg.name)
    setCoins(String(pkg.coins))
    setPriceIdr(String(Math.round((pkg.priceIdr / Math.max(1, pkg.coins)) * 1000)))
    setDiscountPercent(String(pkg.discountPercent))
    setSortOrder(String(pkg.sortOrder))
    setIsActive(pkg.isActive)
    setMsg('')
  }

  function resetForm() {
    setEditId(null)
    setName('')
    setCoins('1000')
    setPriceIdr('10000')
    setDiscountPercent('0')
    setSortOrder(String(packages.length + 1))
    setIsActive(true)
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      await saveCoinPackage({
        id: editId ?? undefined,
        name,
        coins: Number(coins),
        priceIdr: previewGross,
        discountPercent: Number(discountPercent),
        isActive,
        sortOrder: Number(sortOrder),
      })
      await refresh()
      setMsg(editId ? 'Paket koin berhasil diperbarui.' : 'Paket koin baru berhasil ditambahkan.')
      resetForm()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menyimpan paket koin.')
    } finally {
      setBusy(false)
    }
  }

  const previewCoins = Math.max(1, Math.floor(Number(coins) || 1))
  const previewRatePer1000 = Math.max(0, Math.floor(Number(priceIdr) || 0))
  const previewGross = Math.max(0, Math.round((previewCoins / 1000) * previewRatePer1000))
  const previewDisc = Math.min(95, Math.max(0, Math.floor(Number(discountPercent) || 0)))
  const previewFinal = Math.max(0, Math.round((previewGross * (100 - previewDisc)) / 100))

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
            const res = await updateCoinToIdrRate(Number(rateInput))
            setRate(res.coinToIdrRate)
            setRateInput(String(res.coinToIdrRate))
            setMsg(`Kurs konversi berhasil diperbarui: 1 Koin = ${rupiah(res.coinToIdrRate)}.`)
          } catch (err) {
            setMsg(err instanceof Error ? err.message : 'Gagal menyimpan kurs konversi.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <h3><Coins size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Kurs Konversi Koin ↔ Rupiah</h3>
        <p className="hc-muted" style={{ margin: 0 }}>
          <strong>Deposit</strong>, <strong>Iklan Teks</strong>, <strong>Iklan Grup</strong>, dan <strong>Iklan FP</strong> menggunakan saldo <strong>Rupiah</strong>.
          Saldo <strong>Koin</strong> digunakan khusus untuk <strong>Gift</strong> dan dapat dikonversi dua arah (Rupiah ↔ Koin) sesuai kurs di bawah.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <label style={{ minWidth: 220, flex: '0 1 260px' }}>
            Nilai Rupiah per 1 Koin (Rp)
            <input
              type="number"
              min={1}
              max={1000000}
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="hc-btn-primary" disabled={busy}>
            <Check size={14} /> Simpan Kurs
          </button>
        </div>
        <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'rgba(15, 118, 110, 0.06)', border: '1px solid var(--border, #e2e8f0)' }}>
          Kurs aktif: <strong>1 Koin = {rupiah(rate)}</strong> · <strong>1.000 Koin = {rupiah(rate * 1000)}</strong>
        </div>
      </form>

      <form className="hc-card hc-field-stack" onSubmit={(e) => void handleSave(e)}>
        <h3>{editId ? 'Edit Paket Deposit Koin' : 'Tambah Pilihan Paket Deposit Koin'}</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <label>
            Nama Paket
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Paket Populer" required />
          </label>
          <label>
            Jumlah Koin
            <input type="number" min={1} value={coins} onChange={(e) => setCoins(e.target.value)} required />
          </label>
          <label>
            Harga per 1.000 Koin (Rp)
            <input type="number" min={100} value={priceIdr} onChange={(e) => setPriceIdr(e.target.value)} required />
          </label>
          <label>
            Diskon (%)
            <input type="number" min={0} max={95} value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} />
          </label>
          <label>
            Urutan Tampil
            <input type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </label>
        </div>

        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} style={{ width: 'auto' }} />
          <span>Aktifkan paket ini (tampilkan di menu Deposit pengguna)</span>
        </label>

        <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'rgba(15, 118, 110, 0.06)', border: '1px solid var(--border, #e2e8f0)' }}>
          Pratinjau: <strong>{(Number(coins) || 0).toLocaleString('id-ID')} Koin</strong> · Harga{' '}
          {previewDisc > 0 && <span style={{ textDecoration: 'line-through', color: '#64748b', marginRight: 6 }}>{rupiah(previewGross)}</span>}
          <strong>{rupiah(previewFinal)}</strong>
          {previewDisc > 0 && <span style={{ color: '#0f766e', marginLeft: 6 }}>(Diskon {previewDisc}%)</span>}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="submit" className="hc-btn-primary" disabled={busy}>
            {editId ? <><Check size={14} /> Simpan Perubahan</> : <><Plus size={14} /> Tambah Paket</>}
          </button>
          {editId && (
            <button type="button" className="hc-btn-small" onClick={resetForm}>
              Batal Edit
            </button>
          )}
        </div>
      </form>

      <div className="hc-card">
        <h3>Daftar Paket Deposit Koin ({packages.length})</h3>
        {loading ? (
          <p className="hc-muted">Memuat paket koin…</p>
        ) : packages.length === 0 ? (
          <p className="hc-muted">Belum ada paket koin. Tambahkan melalui form di atas.</p>
        ) : (
          <ul className="hc-list">
            {packages.map((pkg) => (
              <li key={pkg.id} className="hc-list-row" style={{ opacity: pkg.isActive ? 1 : 0.6 }}>
                <div>
                  <strong>
                    {pkg.name} · {pkg.coins.toLocaleString('id-ID')} Koin
                    {pkg.discountPercent > 0 && (
                      <span className="hc-pill" style={{ marginLeft: 8, background: '#dcfce7', color: '#166534' }}>
                        -{pkg.discountPercent}%
                      </span>
                    )}
                  </strong>
                  <div className="hc-muted">
                    {pkg.discountPercent > 0 && (
                      <span style={{ textDecoration: 'line-through', marginRight: 6 }}>{rupiah(pkg.priceIdr)}</span>
                    )}
                    <strong>{rupiah(pkg.finalPriceIdr)}</strong> · Urutan #{pkg.sortOrder} · {pkg.isActive ? 'Aktif' : 'Nonaktif'}
                  </div>
                </div>
                <div className="hc-row-actions">
                  <button type="button" className="hc-btn-small" onClick={() => startEdit(pkg)} aria-label="Edit paket">
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="hc-btn-small"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await toggleCoinPackageActive(pkg.id, !pkg.isActive)
                        await refresh()
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    {pkg.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    className="hc-icon-danger"
                    disabled={busy}
                    aria-label="Hapus paket"
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await deleteCoinPackage(pkg.id)
                        await refresh()
                        setMsg(`Paket "${pkg.name}" dihapus.`)
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="hc-card">
        <h3>Antrean Deposit & Penarikan Koin ({pendingTx.length})</h3>
        {pendingTx.length === 0 ? (
          <p className="hc-muted">Tidak ada permintaan deposit/penarikan koin yang menunggu.</p>
        ) : (
          <ul className="hc-list">
            {pendingTx.map((t) => (
              <li key={t.id} className="hc-list-row">
                <div>
                  <strong>
                    {t.type === 'deposit_coin'
                      ? `Deposit Koin · +${Math.abs(t.coins).toLocaleString('id-ID')} Koin (${rupiah(t.amountIdr)})`
                      : t.type === 'convert_to_idr'
                        ? `Konversi Koin → Rupiah · ${Math.abs(t.coins).toLocaleString('id-ID')} Koin → ${rupiah(t.amountIdr)}`
                        : t.type === 'convert_to_coin'
                          ? `Konversi Rupiah → Koin · ${rupiah(t.amountIdr)} → +${Math.abs(t.coins).toLocaleString('id-ID')} Koin`
                          : `Penarikan Koin · ${Math.abs(t.coins).toLocaleString('id-ID')} Koin → Transfer ${rupiah(t.amountIdr)}`}
                  </strong>
                  <div className="hc-muted">
                    {t.userName} ({t.userEmail}) · {t.method} {t.destination ? `→ ${t.destination}` : ''}
                  </div>
                  {t.packageName && <div className="hc-muted">Paket: {t.packageName}{t.discountPercent > 0 ? ` (Diskon ${t.discountPercent}%)` : ''}</div>}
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
        )}
      </div>

      {recentTx.length > 0 && (
        <div className="hc-card">
          <h3>Riwayat Deposit & Penarikan Koin ({recentTx.length})</h3>
          <ul className="hc-list">
            {recentTx.slice(0, 20).map((t) => (
              <li key={t.id} className="hc-list-row">
                <div>
                  <strong>
                    {t.type === 'deposit_coin' ? 'Deposit' : 'Penarikan'} · {Math.abs(t.coins).toLocaleString('id-ID')} Koin ({rupiah(t.amountIdr)})
                  </strong>
                  <div className="hc-muted">{t.userName} · {t.method} · Status: {t.status === 'completed' ? 'Selesai' : 'Ditolak'}</div>
                </div>
                <span className={t.type === 'deposit_coin' ? 'hc-amt-pos' : 'hc-amt-neg'}>
                  {t.type === 'deposit_coin' ? '+' : '-'}{Math.abs(t.coins).toLocaleString('id-ID')} Koin
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
