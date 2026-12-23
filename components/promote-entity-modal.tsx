'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Clock, Megaphone, Wallet, X } from 'lucide-react'
import { getPromoSettings, promoteEntity, type PromoSettings } from '@/app/actions/promotions'
import { formatActionError } from '@/lib/action-error'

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
  const [settings, setSettings] = useState<PromoSettings | null>(null)
  const [loadingSettings, setLoadingSettings] = useState(true)
  const [days, setDays] = useState(7)
  const [tagline, setTagline] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoadingSettings(true)
    getPromoSettings()
      .then((res) => {
        if (!active) return
        setSettings(res)
        if (!res.plans.some((p) => p.days === 7) && res.plans[0]) {
          setDays(res.plans[0].days)
        }
      })
      .catch(() => {
        if (active) setError('Gagal memuat tarif iklan terbaru. Silakan coba lagi.')
      })
      .finally(() => {
        if (active) setLoadingSettings(false)
      })
    return () => {
      active = false
    }
  }, [])

  const plans = settings?.plans ?? []
  const selectedPlan = plans.find((p) => p.days === days) ?? plans[0]
  const labelType = entityType === 'page' ? 'Halaman' : 'Grup'
  const isDisabledByAdmin = settings ? !settings.enabled : false

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!selectedPlan || isDisabledByAdmin) return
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
      const costText =
        res.cost > 0
          ? ` Biaya ${rupiah(res.cost)} dipotong dari saldo Rupiah (sisa ${rupiah(res.newBalance)}).`
          : ' Tarif saat ini gratis.'
      const statusText =
        res.status === 'pending'
          ? `${labelType} "${entityName}" berhasil diajukan untuk iklan selama ${selectedPlan.label} dan menunggu persetujuan admin.`
          : `${labelType} "${entityName}" berhasil diiklankan selama ${selectedPlan.label}!`
      onSuccess(`${statusText}${costText}`)
      onClose()
    } catch (err) {
      setError(formatActionError(err, 'Gagal memasang iklan. Silakan periksa saldo Rupiah Anda.'))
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
        style={{ width: '100%', maxWidth: 460, maxHeight: '90dvh', overflowY: 'auto', position: 'relative' }}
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
          Promosikan <strong>{entityName}</strong> agar tampil di daftar {labelType.toLowerCase()} dengan badge <strong>Disponsori</strong>.
        </p>

        {loadingSettings ? (
          <div className="hc-muted" style={{ fontSize: 13, padding: '12px 0' }}>
            Memuat paket & tarif iklan terbaru…
          </div>
        ) : isDisabledByAdmin ? (
          <div className="hc-alert">
            Fitur iklan {labelType.toLowerCase()} sedang dinonaktifkan sementara oleh admin.
          </div>
        ) : (
          <>
            <div className="hc-promo-grid">
              {plans.map((plan) => (
                <button
                  key={plan.days}
                  type="button"
                  className={`hc-promo-plan ${selectedPlan?.days === plan.days ? 'is-selected' : ''}`}
                  onClick={() => setDays(plan.days)}
                >
                  <strong>{plan.days} Hari</strong>
                  {plan.discountPct > 0 && plan.gross > 0 && (
                    <span style={{ fontSize: 11, textDecoration: 'line-through', opacity: 0.65 }}>
                      {rupiah(plan.gross)}
                    </span>
                  )}
                  <span>{plan.cost === 0 ? 'Gratis' : rupiah(plan.cost)}</span>
                  {plan.discountPct > 0 && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#0f766e' }}>
                      Hemat {plan.discountPct}%
                    </span>
                  )}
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

            {settings?.requireApproval && (
              <div className="hc-muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={14} /> Iklan akan tayang setelah disetujui admin (jika ditolak, saldo dikembalikan otomatis).
              </div>
            )}

            {selectedPlan && (
              <div className="hc-muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Wallet size={14} />
                {selectedPlan.cost > 0 ? (
                  <>
                    Biaya <strong>{rupiah(selectedPlan.cost)}</strong> langsung dipotong dari saldo Rupiah Anda.
                  </>
                ) : (
                  <>Promo saat ini <strong>Gratis</strong> (tidak memotong saldo Rupiah).</>
                )}
              </div>
            )}
          </>
        )}

        {error && <div className="hc-alert">{error}</div>}

        <button
          type="submit"
          className="hc-btn-primary"
          disabled={busy || loadingSettings || isDisabledByAdmin || !selectedPlan}
        >
          <Megaphone size={15} />{' '}
          {busy
            ? 'Memproses…'
            : isDisabledByAdmin
              ? 'Iklan Dinonaktifkan'
              : selectedPlan
                ? selectedPlan.cost > 0
                  ? `Bayar & Iklankan (${rupiah(selectedPlan.cost)})`
                  : 'Pasang Iklan Gratis'
                : 'Iklankan'}
        </button>
      </form>
    </div>
  )
}
