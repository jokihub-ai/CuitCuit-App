'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Coins, Gift, QrCode, Send, X } from 'lucide-react'
import { QrScannerModal } from '@/components/qr-scanner-modal'
import { getMyCoinOverview, sendCoinGiftByUserId } from '@/app/actions/coins'
import { formatActionError } from '@/lib/action-error'

const GIFTS = [
  { id: 'Kopi', label: '☕ Kopi' },
  { id: 'Bunga', label: '🌸 Bunga' },
  { id: 'Bintang', label: '⭐ Bintang' },
  { id: 'Mahkota', label: '👑 Mahkota' },
]

const PRESETS = [100, 500, 1000, 2500]

export function GiftModal({
  recipientId,
  recipientName,
  onClose,
  onSent,
}: {
  recipientId: string
  recipientName: string
  onClose: () => void
  onSent?: (info: { giftLabel: string; amount: number; note: string }) => void | Promise<void>
}) {
  const [giftLabel, setGiftLabel] = useState('Kopi')
  const [coins, setCoins] = useState('100')
  const [minGiftCoins, setMinGiftCoins] = useState(2)
  const [coinBalance, setCoinBalance] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showScanner, setShowScanner] = useState(false)

  useEffect(() => {
    void getMyCoinOverview()
      .then((res) => { setCoinBalance(res.coinBalance); setMinGiftCoins(res.minGiftCoins) })
      .catch(() => setCoinBalance(0))
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await sendCoinGiftByUserId({
        recipientId,
        coins: Number(coins),
        giftLabel,
        note,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setCoinBalance(res.newCoinBalance)
      await onSent?.({ giftLabel: res.giftLabel, amount: res.coins, note: note.trim() })
      onClose()
    } catch (err) {
      setError(formatActionError(err, 'Gagal mengirim gift koin. Silakan periksa saldo koin Anda dan coba lagi.'))
    } finally {
      setBusy(false)
    }
  }

  const parsedCoins = Math.max(0, Math.floor(Number(coins) || 0))

  return (
    <div
      className="hc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Kirim gift koin ke ${recipientName}`}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9650,
        padding: 16,
      }}
      onClick={onClose}
    >
      <form
        className="hc-card hc-field-stack"
        style={{ width: '100%', maxWidth: 400, position: 'relative' }}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Gift size={18} /> Kirim Gift ke {recipientName}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="hc-btn-small"
              onClick={() => setShowScanner(true)}
              style={{ padding: '4px 8px', fontSize: 12 }}
              title="Scan QR Code Gift"
            >
              <QrCode size={13} /> Scan QR
            </button>
            <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup">
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(217, 119, 6, 0.08)',
            border: '1px solid rgba(217, 119, 6, 0.25)',
            fontSize: 13,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#92400e', fontWeight: 600 }}>
            <Coins size={15} color="#d97706" /> Saldo Koin Saat Ini
          </span>
          <strong style={{ color: '#0f172a' }}>
            {coinBalance === null ? 'Memuat…' : `${coinBalance.toLocaleString('id-ID')} Koin`}
          </strong>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
          {GIFTS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={giftLabel === g.id ? 'hc-btn-primary' : 'hc-btn-small'}
              onClick={() => setGiftLabel(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              className={Number(coins) === p ? 'hc-btn-primary' : 'hc-btn-small'}
              onClick={() => setCoins(String(p))}
            >
              {p.toLocaleString('id-ID')} Koin
            </button>
          ))}
        </div>

        <label>
          Jumlah Koin (min. {minGiftCoins.toLocaleString('id-ID')} Koin)
          <input type="number" min={minGiftCoins} value={coins} onChange={(e) => setCoins(e.target.value)} required />
        </label>

        <label>
          Pesan (opsional)
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Semoga harimu menyenangkan!" />
        </label>

        {error && <div className="hc-alert">{error}</div>}

        <button type="submit" className="hc-btn-primary" disabled={busy}>
          <Send size={15} /> {busy ? 'Mengirim…' : `Kirim ${giftLabel} (${parsedCoins.toLocaleString('id-ID')} Koin)`}
        </button>
      </form>
      {showScanner && <QrScannerModal onClose={() => setShowScanner(false)} />}
    </div>
  )
}
