'use client'

import { type FormEvent, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Gift, Send, Wallet } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { sendGiftByUserId } from '@/app/actions/features'
import { formatActionError } from '@/lib/action-error'

const GIFT_PRESETS = [
  { label: 'Kopi', amount: 5000, emoji: '☕' },
  { label: 'Bunga', amount: 10000, emoji: '🌸' },
  { label: 'Bintang', amount: 25000, emoji: '⭐' },
  { label: 'Mahkota', amount: 50000, emoji: '👑' },
]

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'U'
}

export function QrGiftPage({
  recipient,
  currentUserId,
  initialBalance,
}: {
  recipient: { id: string; name: string; image: string | null; about: string }
  currentUserId: string
  initialBalance: number
}) {
  const [balance, setBalance] = useState(initialBalance)
  const [giftLabel, setGiftLabel] = useState('Kopi')
  const [amount, setAmount] = useState('5000')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const isSelf = recipient.id === currentUserId
  const numericAmount = Math.floor(Number(amount) || 0)
  const insufficient = numericAmount > 0 && balance < numericAmount

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (isSelf) return
    setBusy(true)
    setMsg('')
    setError('')
    try {
      const res = await sendGiftByUserId({
        recipientId: recipient.id,
        amount: numericAmount,
        giftLabel,
        note: note.trim() || undefined,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setBalance((prev) => Math.max(0, prev - numericAmount))
      setNote('')
      setMsg(`Gift ${giftLabel} sebesar ${rupiah(numericAmount)} berhasil dikirim ke ${recipient.name}!`)
    } catch (err) {
      setError(formatActionError(err, 'Gagal mengirim gift. Silakan periksa saldo Anda dan coba lagi.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>
              <Gift size={20} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
              Kirim Gift via QR
            </h1>
            <p>Kirim dukungan atau hadiah saldo langsung dari dompet Anda.</p>
          </div>
          <div className="hc-balance-pill">
            <Wallet size={18} />
            <span>{rupiah(balance)}</span>
          </div>
        </header>

        <div className="hc-card hc-field-stack" style={{ maxWidth: 520 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="avatar avatar-small" style={{ width: 52, height: 52, overflow: 'hidden', flexShrink: 0 }}>
              {recipient.image ? (
                <img src={recipient.image} alt={recipient.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                initials(recipient.name)
              )}
            </span>
            <div>
              <strong style={{ fontSize: 16 }}>{recipient.name}</strong>
              <div className="hc-muted" style={{ fontSize: 13 }}>{recipient.about}</div>
            </div>
          </div>

          {msg && <div className="hc-alert">{msg}</div>}
          {error && <div className="hc-alert" style={{ background: '#fef2f2', color: '#991b1b' }}>{error}</div>}

          {isSelf ? (
            <div className="hc-alert">
              Ini adalah halaman QR Gift milik Anda sendiri. Bagikan QR code di menu <strong>Dompet → QR Gift</strong> agar orang lain dapat mengirim gift kepada Anda.
            </div>
          ) : (
            <form className="hc-field-stack" onSubmit={(e) => void handleSubmit(e)}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {GIFT_PRESETS.map((preset) => {
                  const active = giftLabel === preset.label && numericAmount === preset.amount
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setGiftLabel(preset.label)
                        setAmount(String(preset.amount))
                      }}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: active ? '2px solid #0f766e' : '1px solid var(--border, #cbd5e1)',
                        background: active ? '#f0fdfa' : '#ffffff',
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: 13,
                      }}
                    >
                      <strong>{preset.emoji} {preset.label}</strong>
                      <div className="hc-muted" style={{ fontSize: 12 }}>{rupiah(preset.amount)}</div>
                    </button>
                  )
                })}
              </div>

              <label>Nama Gift
                <input value={giftLabel} onChange={(e) => setGiftLabel(e.target.value)} maxLength={40} required />
              </label>

              <label>Nominal Gift (Rp, min. 100)
                <input type="number" min={100} value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </label>

              <label>Pesan (opsional)
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="Terima kasih atas karyanya!" />
              </label>

              {insufficient && (
                <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
                  Saldo tidak cukup. <Link href="/wallet" style={{ textDecoration: 'underline' }}>Isi saldo di Dompet</Link>
                </p>
              )}

              <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy || insufficient || numericAmount < 100}>
                <Send size={15} /> {busy ? 'Mengirim…' : `Kirim Gift (${rupiah(Math.max(0, numericAmount))})`}
              </button>
            </form>
          )}

          <Link className="hc-btn-small hc-self-start" href="/wallet">
            <ArrowLeft size={14} /> Kembali ke Dompet
          </Link>
        </div>
      </section>
    </main>
  )
}
