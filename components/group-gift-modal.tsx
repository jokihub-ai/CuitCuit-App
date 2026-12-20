'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Gift, Send, X } from 'lucide-react'
import { sendGiftByUserId } from '@/app/actions/features'
import { getGroupMembers } from '@/app/actions/groups'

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
  groupId,
  groupName,
  currentUserId,
  onClose,
  onSent,
}: {
  groupId: string
  groupName: string
  currentUserId: string
  onClose: () => void
  onSent?: (info: { recipientName: string; giftLabel: string; amount: number; note: string }) => void | Promise<void>
}) {
  const [members, setMembers] = useState<Array<{ id: string; name: string }>>([])
  const [recipientId, setRecipientId] = useState('')
  const [giftLabel, setGiftLabel] = useState('Kopi')
  const [amount, setAmount] = useState('5000')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getGroupMembers(groupId)
      .then((list) => {
        if (!active) return
        const others = list.filter((m) => m.id !== currentUserId)
        setMembers(others)
        if (others[0]) setRecipientId(others[0].id)
      })
      .catch(() => {
        if (active) setError('Gagal memuat daftar anggota grup.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [groupId, currentUserId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!recipientId) {
      setError('Pilih anggota penerima gift terlebih dahulu.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await sendGiftByUserId({
        recipientId,
        amount: Number(amount),
        giftLabel,
        note,
      })
      await onSent?.({
        recipientName: res.recipientName,
        giftLabel: res.giftLabel,
        amount: res.amount,
        note: note.trim(),
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim gift.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Kirim gift di grup ${groupName}`}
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
            <Gift size={18} /> Kirim Gift di {groupName}
          </h3>
          <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <p className="hc-muted">Memuat anggota grup…</p>
        ) : members.length === 0 ? (
          <p className="hc-muted">Belum ada anggota lain di grup ini untuk dikirimi gift.</p>
        ) : (
          <>
            <label>
              Pilih Penerima
              <select value={recipientId} onChange={(e) => setRecipientId(e.target.value)} required>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </label>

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
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Terima kasih semuanya!" />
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
