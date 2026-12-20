'use client'

import { type FormEvent, useState } from 'react'
import { Megaphone, Wallet, X } from 'lucide-react'
import { promoteEntity } from '@/app/actions/promotions'
import { formatActionError } from '@/lib/action-error'

const PLANS = [
  { days: 1, label: '1 Hari', cost: 2000 },
  { days: 3, label: '3 Hari', cost: 5000 },
  { days: 7, label: '7 Hari', cost: 10000 },
  { days: 14, label: '14 Hari', cost: 18000 },
  { days: 30, label: '30 Hari', cost: 35000 },
]

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export function PromoteEntityModal({
  entityType,
  entityId,
  entityName,
  onClose,
  onSuccess,
}: {
  entityType: 'group' | 'page'
  entityId: string
  entityName: string
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const [days, setDays] = useState(7)
  const [tagline, setTagline] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const selectedPlan = PLANS.find((p) => p.days === days) ?? PLANS[2]
  const labelType = entityType === 'page' ? 'Halaman' : 'Grup'

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await promoteEntity({
        entityType,
        entityId,
        durationDays: selectedPlan.days,
        tagline,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onSuccess(
        `${labelType} "${entityName}" berhasil diiklankan selama ${selectedPlan.label}! Biaya ${rupiah(res.cost)} dipotong dari saldo (sisa ${rupiah(res.newBalance)}).`,
      )
      onClose()
    } catch (err) {
      setError(formatActionError(err, 'Gagal memasang iklan. Silakan periksa saldo dompet Anda.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="hc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Iklankan ${labelType} ${entityName}`}
      onClick={onClose}
    >
      <form
        className="hc-card hc-field-stack"
        style={{ width: '100%', maxWidth: 440, position: 'relative' }}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Megaphone size={18} /> Iklankan {labelType}
          </h3>
          <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
          Promosikan <strong>{entityName}</strong> agar tampil paling atas di daftar {labelType.toLowerCase()} dengan badge <strong>Disponsori</strong>.
        </p>

        <div className="hc-promo-grid">
          {PLANS.map((plan) => (
            <button
              key={plan.days}
              type="button"
              className={`hc-promo-plan ${days === plan.days ? 'is-selected' : ''}`}
              onClick={() => setDays(plan.days)}
            >
              <strong>{plan.label}</strong>
              <span>{rupiah(plan.cost)}</span>
            </button>
          ))}
        </div>

        <label>
          Slogan singkat (opsional)
          <input
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            maxLength={120}
            placeholder={`Contoh: Yuk gabung ke ${entityName}!`}
          />
        </label>

        <div className="hc-muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Wallet size={14} /> Biaya <strong>{rupiah(selectedPlan.cost)}</strong> langsung dipotong dari saldo Dompet Anda.
        </div>

        {error && <div className="hc-alert">{error}</div>}

        <button type="submit" className="hc-btn-primary" disabled={busy}>
          <Megaphone size={15} /> {busy ? 'Memproses…' : `Bayar & Iklankan (${rupiah(selectedPlan.cost)})`}
        </button>
      </form>
    </div>
  )
}
