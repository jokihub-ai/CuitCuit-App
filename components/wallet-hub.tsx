'use client'

import { type FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowUpRight, Coins, Gift, Lock, Plus, QrCode, Send, Settings, Sparkles, Wallet } from 'lucide-react'
import { BankPicker } from '@/components/bank-picker'
import { MyGiftQrCard } from '@/components/my-gift-qr-card'
import { formatActionError } from '@/lib/action-error'
import { AppRail } from '@/components/app-rail'
import {
  claimDailyLoginCommission,
  getWalletOverview,
  requestWithdraw,
  sendTransferOrGift,
} from '@/app/actions/features'
import {
  getMyCoinOverview,
  requestCoinDeposit,
  requestCoinWithdraw,
  type CoinPackage,
  type CoinTransaction,
} from '@/app/actions/coins'
import {
  addBankAccount,
  claimQualifiedGroupCommission,
  claimQualifiedPageCommission,
  getBankAccounts,
  getCommissionEligibility,
  toggleBankAccountActive,
  type BankAccountItem,
} from '@/app/actions/upgrades'

type WalletData = Awaited<ReturnType<typeof getWalletOverview>>
type EligibilityData = Awaited<ReturnType<typeof getCommissionEligibility>>

const COIN_TO_IDR_RATE = 10

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function koin(n: number) {
  return `${Math.round(n).toLocaleString('id-ID')} Koin`
}

export function WalletHub({
  initial,
  initialEligibility,
  initialBanks,
  userId = '',
  userName = 'Pengguna',
}: {
  initial: WalletData
  initialEligibility: EligibilityData
  initialBanks: BankAccountItem[]
  userId?: string
  userName?: string
}) {
  const [data, setData] = useState(initial)
  const [elig, setElig] = useState(initialEligibility)
  const [banks, setBanks] = useState(initialBanks)
  const [tab, setTab] = useState<'commission' | 'deposit' | 'withdraw' | 'transfer' | 'banks' | 'qr'>('commission')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const [coinBalance, setCoinBalance] = useState(0)
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([])
  const [coinTransactions, setCoinTransactions] = useState<CoinTransaction[]>([])
  const [selectedPackageId, setSelectedPackageId] = useState('')
  const [depMethod, setDepMethod] = useState('Transfer Bank / QRIS')
  const [depNote, setDepNote] = useState('')
  const [wdCoins, setWdCoins] = useState('')

  const [wdAmount, setWdAmount] = useState('')
  const [selectedBankId, setSelectedBankId] = useState(initialBanks[0]?.id ?? '')

  const [newBankName, setNewBankName] = useState('BCA')
  const [newBankNum, setNewBankNum] = useState('')
  const [newBankHolder, setNewBankHolder] = useState('')

  const [tfEmail, setTfEmail] = useState('')
  const [tfAmount, setTfAmount] = useState('')
  const [tfKind, setTfKind] = useState<'transfer' | 'gift'>('gift')
  const [tfGift, setTfGift] = useState('Kopi')
  const [tfNote, setTfNote] = useState('')

  async function refresh() {
    const [w, e, b, c] = await Promise.all([
      getWalletOverview(),
      getCommissionEligibility(),
      getBankAccounts(),
      getMyCoinOverview(),
    ])
    setData(w)
    setElig(e)
    setBanks(b)
    setCoinBalance(c.coinBalance)
    setCoinPackages(c.packages)
    setCoinTransactions(c.transactions)
    if (!selectedPackageId && c.packages[0]) setSelectedPackageId(c.packages[0].id)
    if (!selectedBankId && b[0]) setSelectedBankId(b[0].id)
  }

  useEffect(() => {
    void getMyCoinOverview()
      .then((c) => {
        setCoinBalance(c.coinBalance)
        setCoinPackages(c.packages)
        setCoinTransactions(c.transactions)
        if (c.packages[0]) setSelectedPackageId(c.packages[0].id)
      })
      .catch(() => undefined)
  }, [])

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setMsg('')
    try {
      const okMsg = await action()
      await refresh()
      setMsg(okMsg)
    } catch (err) {
      setMsg(formatActionError(err, 'Operasi gagal. Silakan coba lagi.'))
    } finally {
      setBusy(false)
    }
  }

  function handleDeposit(e: FormEvent) {
    e.preventDefault()
    const pkg = coinPackages.find((p) => p.id === selectedPackageId) ?? coinPackages[0]
    if (!pkg) {
      setMsg('Belum ada paket koin yang aktif. Silakan hubungi admin.')
      return
    }
    void run(async () => {
      await requestCoinDeposit({ packageId: pkg.id, method: depMethod, note: depNote })
      setDepNote('')
      return `Permintaan deposit ${pkg.name} (${pkg.coins.toLocaleString('id-ID')} Koin · ${rupiah(pkg.finalPriceIdr)}) dikirim. Setelah disetujui admin, saldo koin langsung masuk.`
    })
  }

  function handleCoinWithdraw(e: FormEvent) {
    e.preventDefault()
    const bank = activeBanks.find((b) => b.id === selectedBankId) ?? activeBanks[0]
    if (!bank) {
      setMsg('Tidak ada rekening aktif. Aktifkan atau tambahkan rekening di tab Rekening.')
      return
    }
    void run(async () => {
      const res = await requestCoinWithdraw({
        coins: Number(wdCoins),
        method: bank.bankName,
        destination: `${bank.accountNumber} a.n. ${bank.accountHolder}`,
      })
      setWdCoins('')
      return `Permintaan penarikan ${res.coins.toLocaleString('id-ID')} Koin (${rupiah(res.payoutIdr)}) dikirim. Admin akan memproses transfer secara manual.`
    })
  }

  const activeBanks = banks.filter((b) => b.isActive)
  const lockedAccountHolder = banks[0]?.accountHolder?.trim() ?? ''

  function handleWithdraw(e: FormEvent) {
    e.preventDefault()
    const bank = activeBanks.find((b) => b.id === selectedBankId) ?? activeBanks[0]
    if (!bank) {
      setMsg('Tidak ada rekening aktif. Aktifkan atau tambahkan rekening di tab Rekening.')
      return
    }
    void run(async () => {
      await requestWithdraw({
        amount: Number(wdAmount),
        method: bank.bankName,
        destination: `${bank.accountNumber} a.n. ${bank.accountHolder}`,
      })
      setWdAmount('')
      return 'Permintaan penarikan dikirim dan menunggu proses admin.'
    })
  }

  function handleAddBank(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      const res = await addBankAccount({
        bankName: newBankName,
        accountNumber: newBankNum,
        accountHolder: lockedAccountHolder || newBankHolder,
      })
      if (!res.ok) throw new Error(res.error)
      setNewBankNum('')
      setNewBankHolder('')
      return 'Rekening berhasil disimpan dan terkunci permanen.'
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
            <p>Klaim komisi, kelola hingga 5 rekening terkunci, deposit/penarikan, serta transfer/gift.</p>
          </div>
          <div className="hc-wallet-header-actions">
            <div className="hc-balance-pill" title="Saldo Koin (1 koin = Rp10 saat penarikan manual)">
              <Coins size={18} />
              <span>{koin(coinBalance)}</span>
            </div>
            <button
              type="button"
              className={`hc-btn-small hc-qr-shortcut ${tab === 'qr' ? 'is-active' : ''}`}
              onClick={() => setTab('qr')}
              aria-label="Tampilkan QR Code Gift"
            >
              <QrCode size={15} /> QR Gift
            </button>
          </div>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        <div className="hc-tabs">
          <button type="button" className={tab === 'commission' ? 'is-active' : ''} onClick={() => setTab('commission')}><Sparkles size={14} /> Komisi</button>
          <button type="button" className={tab === 'banks' ? 'is-active' : ''} onClick={() => setTab('banks')}><Lock size={14} /> Rekening ({banks.length}/5)</button>
          <button type="button" className={tab === 'deposit' ? 'is-active' : ''} onClick={() => setTab('deposit')}><ArrowDownLeft size={14} /> Deposit</button>
          <button type="button" className={tab === 'withdraw' ? 'is-active' : ''} onClick={() => setTab('withdraw')}><ArrowUpRight size={14} /> Penarikan</button>
          <button type="button" className={tab === 'transfer' ? 'is-active' : ''} onClick={() => setTab('transfer')}><Gift size={14} /> Transfer / Gift</button>
          <button type="button" className={tab === 'qr' ? 'is-active' : ''} onClick={() => setTab('qr')}><QrCode size={14} /> QR Gift</button>
        </div>

        {tab === 'commission' && (
          <div className="hc-stack">
            <div className="hc-card hc-list-row">
              <div>
                <strong>Komisi Login Harian</strong>
                <div className="hc-muted">Nominal diatur admin: {koin(elig.rates.dailyLogin)} / hari</div>
              </div>
              <button
                type="button"
                className="hc-btn-primary"
                disabled={busy || data.loginClaimedToday || elig.rates.dailyLogin <= 0}
                onClick={() => void run(async () => {
                  const res = await claimDailyLoginCommission()
                  return `Berhasil klaim komisi login ${koin(res.amount)}.`
                })}
              >
                {data.loginClaimedToday ? 'Sudah Diklaim' : 'Klaim Sekarang'}
              </button>
            </div>

            <div className="hc-card">
              <div className="hc-list-row" style={{ border: 0, padding: 0, background: 'transparent' }}>
                <h3>Komisi Grup Aktif ({koin(elig.rates.groupPerActiveMember)} / anggota aktif)</h3>
                <Link className="hc-btn-small" href="/groups/manage"><Settings size={13} /> Kelola Grup</Link>
              </div>
              <p className="hc-muted">Syarat: umur grup &ge; {elig.rates.groupMinAgeDays} hari <strong>atau</strong> minimal {elig.rates.groupMinActiveMembers} anggota aktif harian mengirim pesan/komentar hari ini.</p>
              {elig.groups.length === 0 ? (
                <p className="hc-muted">Buat grup terlebih dahulu untuk memperoleh komisi grup aktif.</p>
              ) : (
                <ul className="hc-list">
                  {elig.groups.map((g) => (
                    <li key={g.id} className="hc-list-row">
                      <div>
                        <strong>{g.name}</strong>
                        <div className="hc-muted">Umur {g.ageDays}/{elig.rates.groupMinAgeDays} hari · Anggota aktif harian {g.activeMembers}/{elig.rates.groupMinActiveMembers} · Estimasi {koin(g.estimatedAmount)}</div>
                      </div>
                      <button
                        type="button"
                        className="hc-btn-small"
                        disabled={busy || g.claimedToday || !g.eligible || g.estimatedAmount <= 0}
                        onClick={() => void run(async () => {
                          const res = await claimQualifiedGroupCommission(g.id)
                          return `Komisi grup ${g.name} cair: ${koin(res.amount)}.`
                        })}
                      >
                        {g.claimedToday ? 'Sudah Diklaim' : g.eligible ? 'Klaim' : 'Belum Memenuhi'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="hc-card">
              <div className="hc-list-row" style={{ border: 0, padding: 0, background: 'transparent' }}>
                <h3>Komisi Halaman / Fans Page ({koin(elig.rates.pagePer1kViews)} / 1.000 views)</h3>
                <Link className="hc-btn-small" href="/community/manage"><Settings size={13} /> Kelola Halaman</Link>
              </div>
              <p className="hc-muted">Syarat: umur halaman &ge; {elig.rates.pageMinAgeDays} hari.</p>
              {elig.pages.length === 0 ? (
                <p className="hc-muted">Buat halaman / fans page terlebih dahulu di menu Halaman.</p>
              ) : (
                <ul className="hc-list">
                  {elig.pages.map((p) => (
                    <li key={p.id} className="hc-list-row">
                      <div>
                        <strong>{p.name} (@{p.slug})</strong>
                        <div className="hc-muted">Umur {p.ageDays}/{elig.rates.pageMinAgeDays} hari · {p.viewCount.toLocaleString('id-ID')} views · Estimasi {koin(p.estimatedAmount)}</div>
                      </div>
                      <button
                        type="button"
                        className="hc-btn-small"
                        disabled={busy || p.claimedToday || !p.eligible || p.estimatedAmount <= 0}
                        onClick={() => void run(async () => {
                          const res = await claimQualifiedPageCommission(p.id)
                          return `Komisi views halaman ${p.name} cair: ${koin(res.amount)}.`
                        })}
                      >
                        {p.claimedToday ? 'Sudah Diklaim' : p.eligible ? 'Klaim' : `Belum ${elig.rates.pageMinAgeDays} Hari`}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === 'banks' && (
          <div className="hc-stack">
            <div className="hc-card">
              <h3><Lock size={15} /> Rekening Tersimpan (Terkunci · {banks.length}/5)</h3>
              <p className="hc-muted">Demi keamanan, nama pemilik dan nomor rekening yang sudah disimpan akan terkunci permanen. Anda dapat menambah hingga maksimal 5 rekening.</p>
              {banks.length === 0 ? (
                <p className="hc-muted">Belum ada rekening tersimpan.</p>
              ) : (
                <ul className="hc-list">
                  {banks.map((b) => (
                    <li key={b.id} className="hc-list-row" style={{ opacity: b.isActive ? 1 : 0.65 }}>
                      <div>
                        <strong>{b.bankName} · {b.accountNumber}</strong>
                        <div className="hc-muted">
                          a.n. {b.accountHolder} ·{' '}
                          <span style={{ color: b.isActive ? '#0f766e' : '#b91c1c', fontWeight: 600 }}>
                            {b.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                      </div>
                      <div className="hc-row-actions">
                        <span className="hc-pill"><Lock size={10} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 3 }} />Terkunci</span>
                        <button
                          type="button"
                          className="hc-btn-small"
                          disabled={busy}
                          onClick={() => void run(async () => {
                            const res = await toggleBankAccountActive(b.id, !b.isActive)
                            if (!res.ok) throw new Error(res.error)
                            return b.isActive
                              ? `Rekening ${b.bankName} dinonaktifkan (tidak akan muncul di pilihan penarikan).`
                              : `Rekening ${b.bankName} diaktifkan kembali.`
                          })}
                        >
                          {b.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {banks.length < 5 && (
              <form className="hc-card hc-field-stack" onSubmit={handleAddBank}>
                <h3><Plus size={15} /> Tambah Rekening Baru</h3>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Bank / E-Wallet</div>
                  <BankPicker value={newBankName} onChange={setNewBankName} />
                </div>
                <label>Nomor Rekening / Nomor E-Wallet<input value={newBankNum} onChange={(e) => setNewBankNum(e.target.value)} placeholder="Contoh: 1234567890" required /></label>
                <label>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    Nama Pemilik Rekening
                    {lockedAccountHolder && (
                      <span className="hc-pill">
                        <Lock size={10} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 3 }} />
                        Terkunci
                      </span>
                    )}
                  </span>
                  <input
                    value={lockedAccountHolder || newBankHolder}
                    onChange={(e) => {
                      if (!lockedAccountHolder) setNewBankHolder(e.target.value)
                    }}
                    placeholder="Sesuai buku tabungan / akun"
                    readOnly={Boolean(lockedAccountHolder)}
                    disabled={Boolean(lockedAccountHolder)}
                    style={lockedAccountHolder ? { background: '#f1f5f9', color: '#475569', cursor: 'not-allowed' } : undefined}
                    required
                  />
                  {lockedAccountHolder && (
                    <span className="hc-muted" style={{ fontSize: 11, fontWeight: 400 }}>
                      Nama pemilik terkunci sesuai rekening pertama ({lockedAccountHolder}). Anda hanya dapat menambah nomor rekening baru.
                    </span>
                  )}
                </label>
                <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>Simpan & Kunci Rekening</button>
              </form>
            )}
          </div>
        )}

        {tab === 'deposit' && (
          <form className="hc-card hc-field-stack" onSubmit={handleDeposit}>
            <h3><Coins size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Top Up Koin (Deposit)</h3>
            <p className="hc-muted" style={{ margin: 0 }}>
              Pilih paket koin di bawah. Setelah pembayaran disetujui admin, deposit langsung dikonversi menjadi saldo <strong>Koin</strong>.
            </p>
            {coinPackages.length === 0 ? (
              <p className="hc-muted">Belum ada pilihan paket koin aktif dari admin.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                {coinPackages.map((pkg) => {
                  const selected = pkg.id === (selectedPackageId || coinPackages[0]?.id)
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedPackageId(pkg.id)}
                      style={{
                        textAlign: 'left',
                        padding: '12px 14px',
                        borderRadius: 14,
                        cursor: 'pointer',
                        border: selected ? '2px solid #0f766e' : '1px solid var(--border, #cbd5e1)',
                        background: selected ? 'rgba(15, 118, 110, 0.08)' : '#ffffff',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        position: 'relative',
                      }}
                    >
                      {pkg.discountPercent > 0 && (
                        <span style={{ alignSelf: 'flex-start', fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 999, background: '#dcfce7', color: '#166534' }}>
                          HEMAT {pkg.discountPercent}%
                        </span>
                      )}
                      <strong style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 5, color: '#0f172a' }}>
                        <Coins size={15} color="#d97706" /> {pkg.coins.toLocaleString('id-ID')}
                      </strong>
                      <span style={{ fontSize: 11, color: '#64748b' }}>{pkg.name}</span>
                      <div style={{ marginTop: 4, fontSize: 13 }}>
                        {pkg.discountPercent > 0 && (
                          <div style={{ textDecoration: 'line-through', color: '#94a3b8', fontSize: 11 }}>
                            {rupiah(pkg.priceIdr)}
                          </div>
                        )}
                        <strong style={{ color: '#0f766e' }}>{rupiah(pkg.finalPriceIdr)}</strong>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
            <label>Metode pembayaran<input value={depMethod} onChange={(e) => setDepMethod(e.target.value)} required /></label>
            <label>Catatan / Nomor referensi<input placeholder="Opsional" value={depNote} onChange={(e) => setDepNote(e.target.value)} /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy || coinPackages.length === 0}>
              Kirim Permintaan Top Up Koin
            </button>
          </form>
        )}

        {tab === 'withdraw' && (
          <div className="hc-stack">
          <form className="hc-card hc-field-stack" onSubmit={handleCoinWithdraw}>
            <h3><Coins size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Tarik Koin ke Rupiah (Manual)</h3>
            <p className="hc-muted" style={{ margin: 0 }}>
              Saldo koin Anda: <strong>{coinBalance.toLocaleString('id-ID')} Koin</strong> · Kurs konversi tetap: <strong>1 koin = Rp{COIN_TO_IDR_RATE}</strong>.
            </p>
            {banks.length === 0 ? (
              <p className="hc-muted">Tambahkan rekening di tab <strong>Rekening</strong> terlebih dahulu.</p>
            ) : activeBanks.length === 0 ? (
              <p className="hc-muted">Aktifkan salah satu rekening di tab <strong>Rekening</strong> untuk menarik koin.</p>
            ) : (
              <>
                <label>Rekening Tujuan (Terkunci & Aktif)
                  <select value={activeBanks.some((b) => b.id === selectedBankId) ? selectedBankId : activeBanks[0].id} onChange={(e) => setSelectedBankId(e.target.value)}>
                    {activeBanks.map((b) => (
                      <option key={b.id} value={b.id}>{b.bankName} — {b.accountNumber} (a.n. {b.accountHolder})</option>
                    ))}
                  </select>
                </label>
                <label>
                  Jumlah Koin yang Ditarik (min. 100 Koin)
                  <input type="number" min={100} max={Math.max(100, coinBalance)} value={wdCoins} onChange={(e) => setWdCoins(e.target.value)} required />
                </label>
                <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'rgba(15, 118, 110, 0.06)', border: '1px solid var(--border, #e2e8f0)' }}>
                  Estimasi Rupiah diterima: <strong>{rupiah(Math.max(0, Math.floor(Number(wdCoins) || 0)) * COIN_TO_IDR_RATE)}</strong> (transfer manual oleh admin)
                </div>
                <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy || coinBalance < 100}>
                  Ajukan Penarikan Koin
                </button>
              </>
            )}
          </form>
          <form className="hc-card hc-field-stack" onSubmit={handleWithdraw}>
            <h3>Penarikan Saldo Lama (Rupiah)</h3>
            {banks.length === 0 ? (
              <p className="hc-muted">Anda belum memiliki rekening tersimpan. Tambahkan di tab <strong>Rekening</strong> terlebih dahulu.</p>
            ) : activeBanks.length === 0 ? (
              <p className="hc-muted">Semua rekening Anda sedang <strong>nonaktif</strong>. Aktifkan salah satu rekening di tab <strong>Rekening</strong> untuk mengajukan penarikan.</p>
            ) : (
              <>
                <label>Pilih Rekening Tujuan (Terkunci & Aktif)
                  <select value={activeBanks.some((b) => b.id === selectedBankId) ? selectedBankId : activeBanks[0].id} onChange={(e) => setSelectedBankId(e.target.value)}>
                    {activeBanks.map((b) => (
                      <option key={b.id} value={b.id}>{b.bankName} — {b.accountNumber} (a.n. {b.accountHolder})</option>
                    ))}
                  </select>
                </label>
                <label>Nominal (min. Rp10.000)<input type="number" min={10000} value={wdAmount} onChange={(e) => setWdAmount(e.target.value)} required /></label>
                <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>Kirim Permintaan Penarikan</button>
              </>
            )}
          </form>
          </div>
        )}

        {tab === 'transfer' && (
          <form className="hc-card hc-field-stack" onSubmit={handleTransfer}>
            <h3>Transfer Antar Pengguna / Gift</h3>
            <label>Jenis
              <select value={tfKind} onChange={(e) => setTfKind(e.target.value as 'transfer' | 'gift')}>
                <option value="gift">Gift Spesial</option>
                <option value="transfer">Transfer Koin</option>
              </select>
            </label>
            {tfKind === 'gift' && (
              <label>Pilih Gift
                <select value={tfGift} onChange={(e) => setTfGift(e.target.value)}>
                  <option value="Kopi">Kopi</option>
                  <option value="Bunga">Bunga</option>
                  <option value="Bintang">Bintang</option>
                  <option value="Mahkota">Mahkota</option>
                </select>
              </label>
            )}
            <label>Email pengguna penerima<input type="email" value={tfEmail} onChange={(e) => setTfEmail(e.target.value)} required /></label>
            <label>Jumlah Koin (min. 10 Koin)<input type="number" min={10} value={tfAmount} onChange={(e) => setTfAmount(e.target.value)} required /></label>
            <label>Pesan (opsional)<input value={tfNote} onChange={(e) => setTfNote(e.target.value)} /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}><Send size={15} /> Kirim Koin</button>
          </form>
        )}

        {tab === 'qr' && userId && (
          <MyGiftQrCard userId={userId} userName={userName} />
        )}

        {coinTransactions.length > 0 && (
          <div className="hc-card">
            <h3>Riwayat Transaksi Koin</h3>
            <ul className="hc-list">
              {coinTransactions.map((t) => (
                <li key={t.id} className="hc-list-row">
                  <div>
                    <strong>{t.type === 'deposit_coin' ? `Top Up ${t.packageName || 'Koin'}` : t.type === 'gift_coin_out' ? `Kirim ${t.packageName || 'Gift Koin'}` : t.type === 'gift_coin_in' ? `Terima ${t.packageName || 'Gift Koin'}` : 'Penarikan Koin'}</strong>
                    <div className="hc-muted">
                      {rupiah(t.amountIdr)} · {t.method} · Status: {t.status === 'completed' ? 'Selesai' : t.status === 'rejected' ? 'Ditolak' : 'Menunggu Admin'}
                    </div>
                  </div>
                  <span className={t.coins >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                    {t.coins >= 0 ? '+' : ''}{t.coins.toLocaleString('id-ID')} Koin
                  </span>
                </li>
              ))}
            </ul>
          </div>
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
                    {t.amount >= 0 ? '+' : ''}{t.type === 'withdraw' ? rupiah(t.amount) : koin(t.amount)}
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
