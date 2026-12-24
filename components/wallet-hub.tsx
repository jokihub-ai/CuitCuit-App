'use client'

import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, ChevronRight, Coins, Copy, Gift, Headphones, History, Lock, Plus, QrCode, Send, Settings, Sparkles, Wallet, X } from 'lucide-react'
import { BankPicker } from '@/components/bank-picker'
import { MyGiftQrCard } from '@/components/my-gift-qr-card'
import { formatActionError } from '@/lib/action-error'
import { getSecurityPinStatus } from '@/app/actions/security'
import { AppRail } from '@/components/app-rail'
import {
  cancelDepositRequest,
  claimDailyLoginCommission,
  confirmDepositPayment,
  getDepositDestinationSettings,
  getWalletOverview,
  requestDeposit,
  requestWithdraw,
  sendTransferOrGift,
  type DepositDestinationSettings,
} from '@/app/actions/features'
import {
  convertBalance,
  getMyCoinOverview,
  type CoinTransaction,
  type ConversionBonusTier,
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
const DEPOSIT_PAYMENT_TIMEOUT_MS = 30 * 60 * 1000

function formatCountdown(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(totalSec / 60).toString().padStart(2, '0')
  const s = (totalSec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function koin(n: number) {
  return `${Math.round(n).toLocaleString('id-ID')} Koin`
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

function getTxStatusMeta(status: string): { label: string; bg: string; color: string; border: string } {
  const s = status.toLowerCase()
  if (s === 'awaiting_payment') {
    return { label: 'Menunggu Pembayaran', bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' }
  }
  if (s === 'completed' || s === 'approved' || s === 'success') {
    return { label: 'Selesai', bg: '#dcfce7', color: '#166534', border: '#86efac' }
  }
  if (s === 'rejected' || s === 'cancelled' || s === 'canceled' || s === 'failed') {
    return { label: s === 'rejected' ? 'Batal / Ditolak' : 'Batal', bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' }
  }
  return { label: 'Pending', bg: '#fef3c7', color: '#92400e', border: '#fcd34d' }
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
  type WalletSectionId = 'commission' | 'banks' | 'deposit' | 'convert' | 'withdraw' | 'transfer' | 'qr' | 'history'
  const validWalletSections: WalletSectionId[] = ['commission', 'banks', 'deposit', 'convert', 'withdraw', 'transfer', 'qr', 'history']
  const [tab, setTab] = useState<WalletSectionId | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('tab') as WalletSectionId | null
    const h = window.location.hash.replace('#', '') as WalletSectionId
    if (t && validWalletSections.includes(t)) {
      setTab(t)
    } else if (h && validWalletSections.includes(h)) {
      setTab(h)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!tab) return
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
  }, [tab])

  function openSection(id: WalletSectionId) {
    setMsg('')
    setTab(id)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', id)
    window.history.replaceState(null, '', url.toString())
  }

  function closeSection() {
    setTab(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('tab')
    url.hash = ''
    window.history.replaceState(null, '', url.toString())
  }
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [requirePinWithdraw, setRequirePinWithdraw] = useState(false)
  const [wdPin, setWdPin] = useState('')

  const [coinBalance, setCoinBalance] = useState(0)
  const [buyRate, setBuyRate] = useState(COIN_TO_IDR_RATE)
  const [coinRate, setCoinRate] = useState(COIN_TO_IDR_RATE)
  const [minGiftCoins, setMinGiftCoins] = useState(2)
  const [bonusTiers, setBonusTiers] = useState<ConversionBonusTier[]>([])
  const [coinTransactions, setCoinTransactions] = useState<CoinTransaction[]>([])
  const [depAmount, setDepAmount] = useState('50000')
  const [depMethod, setDepMethod] = useState('Transfer Bank / QRIS')
  const [depNote, setDepNote] = useState('')
  useEffect(() => {
    let active = true
    void getSecurityPinStatus()
      .then((st) => {
        if (active && st) setRequirePinWithdraw(Boolean(st.hasPin && st.requireOnWithdraw))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  const [depDest, setDepDest] = useState<DepositDestinationSettings>({
    bankName: '',
    accountNumber: '',
    accountHolder: '',
    supportContact: '',
    depositEnabled: true,
  })
  const [submittedDeposit, setSubmittedDeposit] = useState<{ txId: string; amount: number; method: string; note: string; expiresAt: string } | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [copiedRek, setCopiedRek] = useState(false)
  const [convDir, setConvDir] = useState<'coin_to_idr' | 'idr_to_coin'>('idr_to_coin')
  const [convAmount, setConvAmount] = useState('')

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
    const [w, e, b, c, d] = await Promise.all([
      getWalletOverview(),
      getCommissionEligibility(),
      getBankAccounts(),
      getMyCoinOverview(),
      getDepositDestinationSettings().catch(() => null),
    ])
    setData(w)
    setElig(e)
    setBanks(b)
    setCoinBalance(c.coinBalance)
    if (d) setDepDest(d)
    if (c.idrToCoinRate > 0) setBuyRate(c.idrToCoinRate)
    if (c.coinToIdrRate > 0) setCoinRate(c.coinToIdrRate)
      setMinGiftCoins(c.minGiftCoins)
    setBonusTiers(c.bonusTiers ?? [])
    setCoinTransactions(c.transactions)
    if (!selectedBankId && b[0]) setSelectedBankId(b[0].id)
  }

  useEffect(() => {
    void getMyCoinOverview()
      .then((c) => {
        setCoinBalance(c.coinBalance)
        if (c.idrToCoinRate > 0) setBuyRate(c.idrToCoinRate)
    if (c.coinToIdrRate > 0) setCoinRate(c.coinToIdrRate)
    setBonusTiers(c.bonusTiers ?? [])
        setCoinTransactions(c.transactions)
      })
      .catch(() => undefined)
    void getDepositDestinationSettings()
      .then((d) => setDepDest(d))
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

  const hasAwaitingPayment = Boolean(submittedDeposit) || data.transactions.some((t) => t.status === 'awaiting_payment')

  useEffect(() => {
    if (!hasAwaitingPayment) return
    const id = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(id)
  }, [hasAwaitingPayment])

  useEffect(() => {
    const expiredFound = data.transactions.some(
      (t) => t.type === 'deposit' && t.status === 'awaiting_payment' && new Date(t.createdAt).getTime() + DEPOSIT_PAYMENT_TIMEOUT_MS <= nowMs,
    )
    if (expiredFound) {
      void refresh()
      if (submittedDeposit && new Date(submittedDeposit.expiresAt).getTime() <= nowMs) {
        setSubmittedDeposit(null)
        setMsg('Batas waktu pembayaran telah habis. Transaksi deposit otomatis dibatalkan.')
      }
    }
  }, [nowMs, data.transactions, submittedDeposit])

  function handleDeposit(e: FormEvent) {
    e.preventDefault()
    if (!depDest.depositEnabled) {
      setMsg('Fitur deposit sedang dinonaktifkan sementara oleh admin.')
      return
    }
    const amount = Math.floor(Number(depAmount) || 0)
    if (amount < 1000) {
      setMsg('Minimal deposit Rp1.000.')
      return
    }
    void run(async () => {
      const res = await requestDeposit({ amount, method: depMethod, note: depNote })
      const latestDest = await getDepositDestinationSettings().catch(() => depDest)
      setDepDest(latestDest)
      setNowMs(Date.now())
      setSubmittedDeposit({ txId: res.txId, amount, method: depMethod, note: depNote, expiresAt: res.expiresAt })
      setDepNote('')
      setCopiedRek(false)
      return `Permintaan deposit ${rupiah(amount)} dibuat (Menunggu Pembayaran). Segera selesaikan transfer sebelum batas waktu berakhir.`
    })
  }

  function handleConfirmPayment(txId: string) {
    void run(async () => {
      await confirmDepositPayment(txId)
      setSubmittedDeposit(null)
      return 'Konfirmasi pembayaran dikirim. Status deposit sekarang Pending menunggu verifikasi admin.'
    })
  }

  function handleCancelDeposit(txId: string) {
    void run(async () => {
      await cancelDepositRequest(txId)
      if (submittedDeposit?.txId === txId) setSubmittedDeposit(null)
      return 'Transaksi deposit dibatalkan.'
    })
  }

  function openDepositPopupForTx(t: WalletData['transactions'][number]) {
    const expiresAt = new Date(new Date(t.createdAt).getTime() + DEPOSIT_PAYMENT_TIMEOUT_MS).toISOString()
    setNowMs(Date.now())
    setCopiedRek(false)
    setSubmittedDeposit({
      txId: t.id,
      amount: t.amount,
      method: t.method || 'Transfer Bank / QRIS',
      note: t.note || '',
      expiresAt,
    })
  }

  function handleConvert(e: FormEvent) {
    e.preventDefault()
    const amount = Math.floor(Number(convAmount) || 0)
    if (amount <= 0) {
      setMsg('Masukkan nominal konversi yang valid.')
      return
    }
    void run(async () => {
      const res = await convertBalance({ direction: convDir, amount })
      setConvAmount('')
      if (convDir === 'coin_to_idr') {
        return `Berhasil mengonversi ${Math.abs(res.coinsDelta).toLocaleString('id-ID')} Koin menjadi ${rupiah(res.idrDelta)}.`
      }
      const bonusInfo = res.bonusCoins > 0 ? ` (termasuk bonus ${res.bonusPercent}% = +${res.bonusCoins.toLocaleString('id-ID')} Koin)` : ''
      return `Berhasil mengonversi ${rupiah(Math.abs(res.idrDelta))} menjadi ${res.coinsDelta.toLocaleString('id-ID')} Koin${bonusInfo}.`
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
      if (requirePinWithdraw && wdPin.length !== 6) {
        throw new Error('Masukkan PIN keamanan 6 digit Anda untuk melanjutkan penarikan.')
      }
      await requestWithdraw({
        amount: Number(wdAmount),
        method: bank.bankName,
        destination: `${bank.accountNumber} a.n. ${bank.accountHolder}`,
        pin: requirePinWithdraw ? wdPin : undefined,
      })
      setWdAmount('')
      setWdPin('')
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
          </div>
          <div className="hc-wallet-header-actions">
            <button
              type="button"
              className="hc-balance-pill"
              onClick={() => openSection('deposit')}
              title="Klik untuk Deposit Saldo Rupiah"
              style={{ cursor: 'pointer', border: 'none' }}
            >
              <Wallet size={17} />
              <span>{rupiah(data.balance)}</span>
            </button>
            <button
              type="button"
              className="hc-balance-pill"
              onClick={() => openSection('convert')}
              title="Klik untuk Konversi Koin ↔ Rupiah"
              style={{ cursor: 'pointer', background: 'var(--card)', color: 'var(--foreground)', border: '1px solid var(--border)' }}
            >
              <Coins size={17} />
              <span>{koin(coinBalance)}</span>
            </button>
            <button
              type="button"
              className={`hc-btn-small hc-qr-shortcut ${tab === 'qr' ? 'is-active' : ''}`}
              onClick={() => openSection('qr')}
              aria-label="Tampilkan QR Code Gift"
            >
              <QrCode size={15} /> QR Gift
            </button>
          </div>
        </header>

        {!tab && msg && <div className="hc-alert">{msg}</div>}

        {(() => {
          const totalTx = data.transactions.length + coinTransactions.length
          const menuItems: Array<{
            id: WalletSectionId
            title: string
            description: string
            icon: ReactNode
            iconBg: string
            iconColor: string
          }> = [
            {
              id: 'commission',
              title: 'Komisi',
              description: '',
              icon: <Sparkles size={19} />,
              iconBg: '#fef3c7',
              iconColor: '#d97706',
            },
            {
              id: 'banks',
              title: `Rekening Tersimpan (${banks.length}/5)`,
              description: '',
              icon: <Lock size={19} />,
              iconBg: '#f1f5f9',
              iconColor: '#475569',
            },
            {
              id: 'deposit',
              title: 'Deposit Saldo',
              description: depDest.depositEnabled ? '' : 'Sedang dinonaktifkan sementara',
              icon: <ArrowDownLeft size={19} />,
              iconBg: depDest.depositEnabled ? '#f0fdf4' : '#f1f5f9',
              iconColor: depDest.depositEnabled ? '#16a34a' : '#64748b',
            },
            {
              id: 'convert',
              title: 'Konversi Koin ↔ Rupiah',
              description: '',
              icon: <ArrowLeftRight size={19} />,
              iconBg: '#eff6ff',
              iconColor: '#2563eb',
            },
            {
              id: 'withdraw',
              title: 'Penarikan Saldo',
              description: '',
              icon: <ArrowUpRight size={19} />,
              iconBg: '#fef2f2',
              iconColor: '#dc2626',
            },
            {
              id: 'transfer',
              title: 'Transfer / Gift',
              description: '',
              icon: <Gift size={19} />,
              iconBg: '#fae8ff',
              iconColor: '#a21caf',
            },
            {
              id: 'qr',
              title: 'QR Gift',
              description: '',
              icon: <QrCode size={19} />,
              iconBg: '#e6f4f1',
              iconColor: '#0f766e',
            },
            {
              id: 'history',
              title: 'Riwayat Transaksi',
              description: '',
              icon: <History size={19} />,
              iconBg: '#eef2ff',
              iconColor: '#4f46e5',
            },
          ]

          const currentItem = menuItems.find((item) => item.id === tab) ?? null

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
                      {item.description && <small>{item.description}</small>}
                    </span>
                    <ChevronRight size={18} className="hc-settings-menu-chevron" />
                  </button>
                ))}
              </div>

              {tab && currentItem && (
                <div
                  className="hc-settings-popup-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="hc-wallet-popup-title"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) closeSection()
                  }}
                >
                  <div
                    className={`hc-settings-popup halo-anim-modal-in${
                      tab === 'commission' || tab === 'banks' || tab === 'convert' || tab === 'history' || tab === 'deposit' || tab === 'withdraw' ? ' is-wide' : ''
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
                          <h2 id="hc-wallet-popup-title">{currentItem.title}</h2>
                          {currentItem.description && <p>{currentItem.description}</p>}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="hc-settings-popup-close"
                        aria-label="Tutup popup dompet"
                        onClick={closeSection}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    <div className="hc-settings-popup-body hc-settings-popup-embed hc-settings-popup-flat">
                      {msg && <div className="hc-alert">{msg}</div>}
        {tab === 'commission' && (
          <div className="hc-stack">
            <div className="hc-card hc-list-row">
              <div>
                <strong>Bonus Login Harian (Koin)</strong>
              </div>
              <button
                type="button"
                className="hc-btn-primary"
                disabled={busy || data.loginClaimedToday || elig.rates.dailyLogin <= 0}
                onClick={() => void run(async () => {
                  const res = await claimDailyLoginCommission()
                  return `Berhasil klaim bonus login ${res.amount.toLocaleString('id-ID')} Koin.`
                })}
              >
                {data.loginClaimedToday ? 'Sudah Diklaim' : 'Klaim Sekarang'}
              </button>
            </div>

            <div className="hc-card">
              <div className="hc-list-row" style={{ border: 0, padding: 0, background: 'transparent' }}>
                <h3>Komisi Grup Aktif</h3>
                <Link className="hc-btn-small" href="/groups/manage"><Settings size={13} /> Kelola Grup</Link>
              </div>
              {elig.groups.length === 0 ? (
                <p className="hc-muted">Buat grup terlebih dahulu untuk memperoleh komisi grup aktif.</p>
              ) : (
                <ul className="hc-list">
                  {elig.groups.map((g) => (
                    <li key={g.id} className="hc-list-row">
                      <div>
                        <strong>{g.name}</strong>
                        <div className="hc-muted">Umur {g.ageDays}/{elig.rates.groupMinAgeDays} hari · Anggota {g.memberCount.toLocaleString('id-ID')}/{elig.rates.groupMinMembers.toLocaleString('id-ID')} · Aktif (≥{elig.rates.groupMinActiveDaysPerMember ?? 20} hari/bln) {g.activeMembers}/{elig.rates.groupMinActiveMembers} · Estimasi {g.estimatedAmount.toLocaleString('id-ID')} Koin</div>
                      </div>
                      <button
                        type="button"
                        className="hc-btn-small"
                        disabled={busy || g.claimedToday || !g.eligible || g.estimatedAmount <= 0}
                        onClick={() => void run(async () => {
                          const res = await claimQualifiedGroupCommission(g.id)
                          return `Komisi grup ${g.name} cair: ${res.amount.toLocaleString('id-ID')} Koin.`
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
                <h3>Komisi Halaman / Fans Page</h3>
                <Link className="hc-btn-small" href="/community/manage"><Settings size={13} /> Kelola Halaman</Link>
              </div>
              {elig.pages.length === 0 ? (
                <p className="hc-muted">Buat halaman / fans page terlebih dahulu di menu Halaman.</p>
              ) : (
                <ul className="hc-list">
                  {elig.pages.map((p) => (
                    <li key={p.id} className="hc-list-row">
                      <div>
                        <strong>{p.name} (@{p.slug})</strong>
                        <div className="hc-muted">Umur {p.ageDays}/{elig.rates.pageMinAgeDays} hari · Follower {p.followerCount.toLocaleString('id-ID')}/{elig.rates.pageMinFollowers.toLocaleString('id-ID')} · {p.viewCount.toLocaleString('id-ID')} views · Estimasi {p.estimatedAmount.toLocaleString('id-ID')} Koin</div>
                      </div>
                      <button
                        type="button"
                        className="hc-btn-small"
                        disabled={busy || p.claimedToday || !p.eligible || p.estimatedAmount <= 0}
                        onClick={() => void run(async () => {
                          const res = await claimQualifiedPageCommission(p.id)
                          return `Komisi views halaman ${p.name} cair: ${res.amount.toLocaleString('id-ID')} Koin.`
                        })}
                      >
                        {p.claimedToday ? 'Sudah Diklaim' : p.eligible ? 'Klaim' : 'Belum Memenuhi'}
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
          <div className="hc-stack">
          {!depDest.depositEnabled ? (
            <div className="hc-card hc-field-stack" style={{ borderColor: '#fca5a5', background: '#fef2f2' }}>
              <h3 style={{ color: '#991b1b' }}>
                <Wallet size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
                Deposit Saldo Sedang Dinonaktifkan
              </h3>
              <p className="hc-muted" style={{ margin: 0, color: '#7f1d1d' }}>
                Admin sedang menutup sementara pengajuan deposit saldo baru. Silakan coba lagi nanti atau cek riwayat transaksi deposit Anda di bawah ini.
              </p>
            </div>
          ) : (
          <form className="hc-card hc-field-stack" onSubmit={handleDeposit}>
            <h3><Wallet size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Deposit Saldo (Rupiah)</h3>
            <p className="hc-muted" style={{ margin: 0 }}>
              Saldo <strong>Rupiah</strong> digunakan untuk <strong>Iklan Teks</strong>, <strong>Iklan Grup</strong>, <strong>Iklan FP</strong>, penarikan bank, dan dapat dikonversi ke <strong>Koin</strong> untuk Gift.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {[10000, 25000, 50000, 100000, 250000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={Number(depAmount) === amt ? 'hc-btn-small hc-promo-cta' : 'hc-btn-small'}
                  onClick={() => setDepAmount(String(amt))}
                >
                  {rupiah(amt)}
                </button>
              ))}
            </div>
            <label>Nominal Deposit (min. Rp1.000)
              <input type="number" min={1000} value={depAmount} onChange={(e) => setDepAmount(e.target.value)} required />
            </label>
            <label>Metode pembayaran<input value={depMethod} onChange={(e) => setDepMethod(e.target.value)} required /></label>
            <label>Catatan / Nomor referensi<input placeholder="Opsional" value={depNote} onChange={(e) => setDepNote(e.target.value)} /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>
              Deposit
            </button>
          </form>
          )}

          {(() => {
            const depCoins = coinTransactions.filter((t) => t.type === 'deposit_coin')
            const depWallet = data.transactions.filter((t) => t.type === 'deposit')
            return (
              <>
                {depCoins.length > 0 && (
                  <div className="hc-card">
                    <h3>Riwayat Deposit Koin</h3>
                    <ul className="hc-list">
                      {depCoins.map((t) => {
                        const sm = getTxStatusMeta(t.status)
                        return (
                          <li key={t.id} className="hc-list-row">
                            <div>
                              <strong>{`Top Up ${t.packageName || 'Koin'}`}</strong>
                              <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                <span>{rupiah(t.amountIdr)} · {t.method}</span>
                                {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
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
                              </div>
                            </div>
                            <span className={t.coins >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                              {t.coins >= 0 ? '+' : ''}{t.coins.toLocaleString('id-ID')} Koin
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}

                <div className="hc-card">
                  <h3>Riwayat Deposit Saldo</h3>
                  {depWallet.length === 0 ? (
                    <p className="hc-muted">Belum ada riwayat deposit.</p>
                  ) : (
                    <ul className="hc-list">
                      {depWallet.map((t) => {
                        const sm = getTxStatusMeta(t.status)
                        return (
                          <li key={t.id} className="hc-list-row">
                            <div>
                              <strong>{t.note || 'Deposit Saldo'}</strong>
                              <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                {t.method ? <span>{t.method}</span> : null}
                                {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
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
                                {t.status === 'awaiting_payment' && (() => {
                                  const rem = Math.max(0, new Date(t.createdAt).getTime() + DEPOSIT_PAYMENT_TIMEOUT_MS - nowMs)
                                  return (
                                    <>
                                      <span style={{ fontSize: 11, fontWeight: 700, color: '#1e40af' }}>
                                        {formatCountdown(rem)}
                                      </span>
                                      <button
                                        type="button"
                                        className="hc-btn-small"
                                        style={{ padding: '2px 8px', fontSize: 11 }}
                                        onClick={() => openDepositPopupForTx(t)}
                                      >
                                        Bayar
                                      </button>
                                      <button
                                        type="button"
                                        className="hc-btn-small"
                                        style={{ padding: '2px 8px', fontSize: 11, color: '#991b1b', borderColor: '#fca5a5' }}
                                        disabled={busy}
                                        onClick={() => handleCancelDeposit(t.id)}
                                      >
                                        Batal
                                      </button>
                                    </>
                                  )
                                })()}
                              </div>
                            </div>
                            <span className={t.amount >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                              {t.amount >= 0 ? '+' : ''}{rupiah(t.amount)}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </>
            )
          })()}
          </div>
        )}

        {tab === 'convert' && (
          <form className="hc-card hc-field-stack" onSubmit={handleConvert}>
            <h3><ArrowLeftRight size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Konversi Koin ↔ Rupiah (Instan)</h3>
            <p className="hc-muted" style={{ margin: 0 }}>
              Saldo Rupiah: <strong>{rupiah(data.balance)}</strong>
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className={convDir === 'idr_to_coin' ? 'hc-btn-primary' : 'hc-btn-small'}
                onClick={() => { setConvDir('idr_to_coin'); setConvAmount('') }}
              >
                Rupiah → Koin
              </button>
              <button
                type="button"
                className={convDir === 'coin_to_idr' ? 'hc-btn-primary' : 'hc-btn-small'}
                onClick={() => { setConvDir('coin_to_idr'); setConvAmount('') }}
              >
                Koin → Rupiah
              </button>
            </div>
            {convDir === 'coin_to_idr' ? (
              <>
                <label>
                  Jumlah Koin yang Dikonversi (min. 1 Koin)
                  <input type="number" min={1} max={Math.max(1, coinBalance)} value={convAmount} onChange={(e) => setConvAmount(e.target.value)} placeholder="Contoh: 100" required />
                </label>
                <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'rgba(15, 118, 110, 0.06)', border: '1px solid var(--border, #e2e8f0)' }}>
                  Hasil konversi: <strong>{rupiah(Math.max(0, Math.floor(Number(convAmount) || 0)) * coinRate)}</strong> langsung masuk ke Saldo Rupiah.
                </div>
                <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy || coinBalance < 1}>
                  Konversi ke Rupiah
                </button>
              </>
            ) : (
              (() => {
                const rawIdr = Math.max(0, Math.floor(Number(convAmount) || 0))
                const baseCoins = Math.floor(rawIdr / Math.max(1, buyRate))
                const idrUsed = baseCoins * Math.max(1, buyRate)
                let matchedBonusPct = 0
                for (const t of bonusTiers) {
                  if (idrUsed >= t.minIdr && t.bonusPercent > matchedBonusPct) matchedBonusPct = t.bonusPercent
                }
                const bonusCoins = Math.floor((baseCoins * matchedBonusPct) / 100)
                const totalCoins = baseCoins + bonusCoins
                return (
                  <>
                    {bonusTiers.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {bonusTiers.map((t, i) => {
                          const active = matchedBonusPct === t.bonusPercent && idrUsed >= t.minIdr
                          return (
                            <button
                              key={i}
                              type="button"
                              className={active ? 'hc-btn-small hc-promo-cta' : 'hc-btn-small'}
                              onClick={() => setConvAmount(String(t.minIdr))}
                            >
                              {rupiah(t.minIdr)} (+{t.bonusPercent}%)
                            </button>
                          )
                        })}
                      </div>
                    )}
                    <label>
                      Nominal Rupiah yang Dikonversi (min. Rp{buyRate.toLocaleString('id-ID')})
                      <input type="number" min={buyRate} step={buyRate} max={Math.max(buyRate, data.balance)} value={convAmount} onChange={(e) => setConvAmount(e.target.value)} placeholder="Contoh: 25000" required />
                    </label>
                    <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'rgba(15, 118, 110, 0.06)', border: '1px solid var(--border, #e2e8f0)' }}>
                      Hasil konversi: <strong>{koin(totalCoins)}</strong>
                      {bonusCoins > 0 ? (
                        <> (<span>{koin(baseCoins)}</span> + <strong style={{ color: '#166534' }}>bonus {matchedBonusPct}% = +{koin(bonusCoins)}</strong>)</>
                      ) : null}{' '}
                      langsung masuk ke Saldo Koin (Gift).
                    </div>
                    <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy || data.balance < buyRate}>
                      Konversi ke Koin
                    </button>
                  </>
                )
              })()
            )}
          </form>
        )}

        {tab === 'withdraw' && (
          <div className="hc-stack">
          <form className="hc-card hc-field-stack" onSubmit={handleWithdraw}>
            <h3><ArrowUpRight size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Penarikan Saldo (Rupiah)</h3>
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
                {requirePinWithdraw && (
                  <label>
                    PIN Keamanan (6 digit)
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="••••••"
                      value={wdPin}
                      onChange={(e) => setWdPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                    />
                  </label>
                )}
                <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy || (requirePinWithdraw && wdPin.length !== 6)}>Kirim Permintaan Penarikan</button>
              </>
            )}
          </form>

          {(() => {
            const wdCoins = coinTransactions.filter((t) => t.type === 'withdraw_coin')
            const wdWallet = data.transactions.filter((t) => t.type === 'withdraw')
            return (
              <>
                {wdCoins.length > 0 && (
                  <div className="hc-card">
                    <h3>Riwayat Penarikan Koin</h3>
                    <ul className="hc-list">
                      {wdCoins.map((t) => {
                        const sm = getTxStatusMeta(t.status)
                        return (
                          <li key={t.id} className="hc-list-row">
                            <div>
                              <strong>Penarikan Koin</strong>
                              <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                <span>{rupiah(t.amountIdr)} · {t.method}</span>
                                {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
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
                              </div>
                            </div>
                            <span className={t.coins >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                              {t.coins >= 0 ? '+' : ''}{t.coins.toLocaleString('id-ID')} Koin
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}

                <div className="hc-card">
                  <h3>Riwayat Penarikan Saldo</h3>
                  {wdWallet.length === 0 ? (
                    <p className="hc-muted">Belum ada riwayat penarikan.</p>
                  ) : (
                    <ul className="hc-list">
                      {wdWallet.map((t) => {
                        const sm = getTxStatusMeta(t.status)
                        return (
                          <li key={t.id} className="hc-list-row">
                            <div>
                              <strong>{t.note || 'Penarikan Saldo'}</strong>
                              <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                {t.method ? <span>{t.method}</span> : null}
                                {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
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
                              </div>
                            </div>
                            <span className={t.amount >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                              {t.amount >= 0 ? '+' : ''}{rupiah(t.amount)}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </>
            )
          })()}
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
            <label>Jumlah Koin (min. {minGiftCoins.toLocaleString('id-ID')} Koin)<input type="number" min={minGiftCoins} value={tfAmount} onChange={(e) => setTfAmount(e.target.value)} required /></label>
            <label>Pesan (opsional)<input value={tfNote} onChange={(e) => setTfNote(e.target.value)} /></label>
            <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}><Send size={15} /> Kirim Koin</button>
          </form>
        )}

        {tab === 'qr' && userId && (
          <MyGiftQrCard userId={userId} userName={userName} />
        )}

        {tab === 'history' && (() => {
          const otherCoinTx = coinTransactions.filter((t) => t.type !== 'deposit_coin' && t.type !== 'withdraw_coin')
          const otherWalletTx = data.transactions.filter((t) => t.type !== 'deposit' && t.type !== 'withdraw')
          return (
          <div className="hc-stack">
        {otherCoinTx.length > 0 && (
          <div className="hc-card">
            <h3>Riwayat Transaksi Koin</h3>
            <ul className="hc-list">
              {otherCoinTx.map((t) => (
                <li key={t.id} className="hc-list-row">
                  <div>
                    <strong>{t.type === 'daily_login_coin' ? 'Bonus Login Harian' : t.type === 'group_commission_coin' ? (t.packageName || 'Komisi Grup') : t.type === 'page_commission_coin' ? (t.packageName || 'Komisi Halaman / FP') : t.type === 'deposit_coin' ? `Top Up ${t.packageName || 'Koin'}` : t.type === 'gift_coin_out' ? `Kirim ${t.packageName || 'Gift Koin'}` : t.type === 'gift_coin_in' ? `Terima ${t.packageName || 'Gift Koin'}` : t.type === 'convert_to_idr' ? 'Konversi Koin → Rupiah' : t.type === 'convert_to_coin' ? 'Konversi Rupiah → Koin' : 'Penarikan Koin'}</strong>
                    {(() => {
                      const sm = getTxStatusMeta(t.status)
                      return (
                        <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          <span>{rupiah(t.amountIdr)} · {t.method}</span>
                          {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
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
                        </div>
                      )
                    })()}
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
          {otherWalletTx.length === 0 ? (
            <p className="hc-muted">Belum ada transaksi lainnya. Riwayat deposit & penarikan dapat dilihat di menu masing-masing.</p>
          ) : (
            <ul className="hc-list">
              {otherWalletTx.map((t) => (
                <li key={t.id} className="hc-list-row">
                  <div>
                    <strong>{t.note || t.type}</strong>
                    {(() => {
                      const sm = getTxStatusMeta(t.status)
                      return (
                        <div className="hc-muted" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          {t.method ? <span>{t.method}</span> : null}
                          {t.createdAt ? <span style={{ fontSize: 11 }}>{formatTxTime(t.createdAt)}</span> : null}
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
                          {t.type === 'deposit' && t.status === 'awaiting_payment' && (() => {
                            const rem = Math.max(0, new Date(t.createdAt).getTime() + DEPOSIT_PAYMENT_TIMEOUT_MS - nowMs)
                            return (
                              <>
                                <span style={{ fontSize: 11, fontWeight: 700, color: '#1e40af' }}>
                                  {formatCountdown(rem)}
                                </span>
                                <button
                                  type="button"
                                  className="hc-btn-small"
                                  style={{ padding: '2px 8px', fontSize: 11 }}
                                  onClick={() => openDepositPopupForTx(t)}
                                >
                                  Bayar
                                </button>
                                <button
                                  type="button"
                                  className="hc-btn-small"
                                  style={{ padding: '2px 8px', fontSize: 11, color: '#991b1b', borderColor: '#fca5a5' }}
                                  disabled={busy}
                                  onClick={() => handleCancelDeposit(t.id)}
                                >
                                  Batal
                                </button>
                              </>
                            )
                          })()}
                        </div>
                      )
                    })()}
                  </div>
                  <span className={t.amount >= 0 ? 'hc-amt-pos' : 'hc-amt-neg'}>
                    {t.amount >= 0 ? '+' : ''}{rupiah(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
          </div>
          )
        })()}
                    </div>
                  </div>
                </div>
              )}
            </>
          )
        })()}

          {submittedDeposit && (
            <div
              className="hc-modal-backdrop"
              style={{ zIndex: 9600 }}
              role="dialog"
              aria-modal="true"
              aria-label="Informasi rekening admin untuk deposit"
              onClick={() => setSubmittedDeposit(null)}
            >
              <div
                className="hc-card hc-field-stack"
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: 'min(100%, 440px)',
                  border: '2px solid var(--primary)',
                  background: 'var(--card)',
                  color: 'var(--foreground)',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <h3 style={{ margin: 0, color: 'var(--primary)' }}>Informasi Rekening Admin</h3>
                  <button
                    type="button"
                    className="hc-btn-small"
                    onClick={() => setSubmittedDeposit(null)}
                    aria-label="Tutup popup rekening admin"
                  >
                    <X size={14} /> Tutup
                  </button>
                </div>
                {(() => {
                  const remainMs = Math.max(0, new Date(submittedDeposit.expiresAt).getTime() - nowMs)
                  const isExpired = remainMs <= 0
                  return (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        padding: '8px 12px',
                        borderRadius: 10,
                        background: isExpired ? '#fee2e2' : '#dbeafe',
                        border: `1px solid ${isExpired ? '#fca5a5' : '#93c5fd'}`,
                        color: isExpired ? '#991b1b' : '#1e40af',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      <span>{isExpired ? 'Waktu pembayaran habis (Batal)' : 'Menunggu Pembayaran'}</span>
                      <span>Batas waktu: {formatCountdown(remainMs)}</span>
                    </div>
                  )
                })()}
                <p className="hc-muted" style={{ margin: 0 }}>
                  Silakan transfer tepat sebesar <strong>{rupiah(submittedDeposit.amount)}</strong> ke rekening tujuan admin berikut, lalu klik <strong>Konfirmasi Pembayaran</strong> agar status berubah menjadi <strong>Pending</strong>:
                </p>
                <div
                  style={{
                    display: 'grid',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: '1px solid var(--border)',
                    background: 'var(--background)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span className="hc-muted">Bank / E-Wallet</span>
                    <strong>{depDest.bankName || 'Belum diatur admin'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="hc-muted">Nomor Rekening</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 16, letterSpacing: '0.03em' }}>
                        {depDest.accountNumber || 'Belum diatur admin'}
                      </strong>
                      {depDest.accountNumber && (
                        <button
                          type="button"
                          className="hc-btn-small"
                          onClick={() => {
                            void navigator.clipboard?.writeText(depDest.accountNumber)
                            setCopiedRek(true)
                            setTimeout(() => setCopiedRek(false), 2000)
                          }}
                        >
                          {copiedRek ? <><Check size={13} /> Disalin</> : <><Copy size={13} /> Salin</>}
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span className="hc-muted">Nama Penerima</span>
                    <strong>{depDest.accountHolder || 'Belum diatur admin'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                    <span className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Headphones size={14} /> Kontak Support
                    </span>
                    <strong>{depDest.supportContact || 'Menu Bantuan / Support'}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="hc-btn-small"
                      style={{ color: '#991b1b', borderColor: '#fca5a5' }}
                      disabled={busy}
                      onClick={() => handleCancelDeposit(submittedDeposit.txId)}
                    >
                      Batalkan
                    </button>
                    <Link href="/support" className="hc-btn-small" style={{ textDecoration: 'none' }}>
                      <Headphones size={14} /> Support
                    </Link>
                  </div>
                  <button
                    type="button"
                    className="hc-btn-primary"
                    disabled={busy || new Date(submittedDeposit.expiresAt).getTime() <= nowMs}
                    onClick={() => handleConfirmPayment(submittedDeposit.txId)}
                  >
                    <Check size={14} /> Konfirmasi Pembayaran
                  </button>
                </div>
              </div>
            </div>
          )}
      </section>
    </main>
  )
}
