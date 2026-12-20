'use client'

import { type FormEvent, useState } from 'react'
import { Gift, Send, X } from 'lucide-react'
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

export function GroupGiftModal({
  targetKind,
  targetName,
  ownerId,
  currentUserId,
  onClose,
  onSent,
}: {
  targetKind: 'grup' | 'halaman'
  targetName: string
  ownerId: string
  currentUserId: string
  onClose: () => void
  onSent?: (info: { giftLabel: string; amount: number; note: string }) => void | Promise<void>
}) {
  const [giftLabel, setGiftLabel] = useState('Kopi')
  const [amount, setAmount] = useState('5000')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isOwner = ownerId === currentUserId

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (isOwner) return
    setBusy(true)
    setError('')
    try {
      const res = await sendGiftByUserId({
        recipientId: ownerId,
        amount: Number(amount),
        giftLabel,
        note,
        targetLabel: `${targetKind === 'grup' ? 'Grup' : 'Halaman'} ${targetName}`,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      await onSent?.({
        giftLabel: res.giftLabel,
        amount: res.amount,
        note: note.trim(),
      })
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
      aria-label={`Kirim gift ke ${targetKind} ${targetName}`}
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
        style={{ width: '100%', maxWidth: 420, position: 'relative' }}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Gift size={18} /> Gift untuk {targetKind === 'grup' ? 'Grup' : 'Halaman'} {targetName}
          </h3>
          <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {isOwner ? (
          <p className="hc-muted">
            Anda adalah admin {targetKind} ini. Gift yang dikirim anggota akan langsung masuk ke saldo dompet Anda.
          </p>
        ) : (
          <>
            <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
              Saldo gift akan langsung masuk ke admin {targetKind} <strong>{targetName}</strong>.
            </p>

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
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Semangat terus!" />
            </label>

            {error && <div className="hc-alert">{error}</div>}

            <button type="submit" className="hc-btn-primary" disabled={busy}>
              <Send size={15} /> {busy ? 'Mengirim…' : `Kirim ${giftLabel} (${rupiah(Number(amount) || 0)})`}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
