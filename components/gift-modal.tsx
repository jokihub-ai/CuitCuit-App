'use client'

import { type FormEvent, useState } from 'react'
import { Gift, QrCode, Send, X } from 'lucide-react'
import { QrScannerModal } from '@/components/qr-scanner-modal'
import { sendGiftByUserId } from '@/app/actions/features'
import { formatActionError } from '@/lib/action-error'

const GIFTS = [
  { id: 'Kopi', label: '☕ Kopi' },
  { id: 'Bunga', label: '🌸 Bunga' },
  { id: 'Bintang', label: '⭐ Bintang' },
  { id: 'Mahkota', label: '👑 Mahkota' },
]

const PRESETS = [1000, 5000, 10000, 25000]

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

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
  const [amount, setAmount] = useState('5000')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showScanner, setShowScanner] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await sendGiftByUserId({
        recipientId,
        amount: Number(amount),
        giftLabel,
        note,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      await onSent?.({ giftLabel: res.giftLabel, amount: res.amount, note: note.trim() })
      onClose()
    } catch (err) {
      setError(formatActionError(err, 'Gagal mengirim gift. Silakan periksa saldo Anda dan coba lagi.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Kirim gift ke ${recipientName}`}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 80,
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
              className={Number(amount) === p ? 'hc-btn-primary' : 'hc-btn-small'}
              onClick={() => setAmount(String(p))}
            >
              {rupiah(p)}
            </button>
          ))}
        </div>

        <label>
          Nominal (min. Rp100)
          <input type="number" min={100} value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>

        <label>
          Pesan (opsional)
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Semoga harimu menyenangkan!" />
        </label>

        {error && <div className="hc-alert">{error}</div>}

        <button type="submit" className="hc-btn-primary" disabled={busy}>
          <Send size={15} /> {busy ? 'Mengirim…' : `Kirim ${giftLabel} (${rupiah(Number(amount) || 0)})`}
        </button>
      </form>
      {showScanner && <QrScannerModal onClose={() => setShowScanner(false)} />}
    </div>
  )
}
