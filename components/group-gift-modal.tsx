'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Coins, Gift, Send, X } from 'lucide-react'
import { getMyCoinOverview, sendCoinGiftByUserId } from '@/app/actions/coins'
import { formatActionError } from '@/lib/action-error'

const GIFTS = [
  { id: 'Kopi', label: '☕ Kopi' },
  { id: 'Bunga', label: '🌸 Bunga' },
  { id: 'Bintang', label: '⭐ Bintang' },
  { id: 'Mahkota', label: '👑 Mahkota' },
]

const PRESETS = [100, 500, 1000, 2500]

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
  const [coins, setCoins] = useState('100')
  const [minGiftCoins, setMinGiftCoins] = useState(2)
  const [coinBalance, setCoinBalance] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isOwner = ownerId === currentUserId

  useEffect(() => {
    if (isOwner) return
    void getMyCoinOverview()
      .then((res) => { setCoinBalance(res.coinBalance); setMinGiftCoins(res.minGiftCoins) })
      .catch(() => setCoinBalance(0))
  }, [isOwner])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (isOwner) return
    if (!ownerId) {
      setError(`Admin ${targetKind} tidak ditemukan.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const targetLabel = `${targetKind === 'grup' ? 'Grup' : 'Halaman'} ${targetName}`
      const res = await sendCoinGiftByUserId({
        recipientId: ownerId,
        coins: Number(coins),
        giftLabel,
        note: note.trim() ? `[${targetLabel}] ${note.trim()}` : `[${targetLabel}]`,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setCoinBalance(res.newCoinBalance)
      await onSent?.({
        giftLabel: res.giftLabel,
        amount: res.coins,
        note: note.trim(),
      })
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
      aria-label={`Kirim gift koin ke ${targetKind} ${targetName}`}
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
        style={{ width: '100%', maxWidth: 420, maxHeight: '90dvh', overflowY: 'auto', position: 'relative' }}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Gift size={18} /> Gift Koin untuk {targetKind === 'grup' ? 'Grup' : 'Halaman'} {targetName}
          </h3>
          <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {isOwner ? (
          <p className="hc-muted">
            Anda adalah admin {targetKind} ini. Gift koin yang dikirim anggota akan langsung masuk ke saldo koin Anda.
          </p>
        ) : (
          <>
            <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
              Koin gift akan langsung masuk ke admin {targetKind} <strong>{targetName}</strong>.
            </p>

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
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Semangat terus!" />
            </label>

            {error && <div className="hc-alert" style={{ background: '#fef2f2', color: '#991b1b' }}>{error}</div>}

            <button type="submit" className="hc-btn-primary" disabled={busy}>
              <Send size={15} /> {busy ? 'Mengirim…' : `Kirim ${giftLabel} (${parsedCoins.toLocaleString('id-ID')} Koin)`}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
