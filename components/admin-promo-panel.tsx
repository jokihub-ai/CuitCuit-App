'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Check, Megaphone, Pause, Play, Trash2, X } from 'lucide-react'
import {
  getAdminPromotions,
  getPromoSettings,
  moderatePromotion,
  updatePromoSettings,
  type AdminPromotionItem,
} from '@/app/actions/promotions'
import { formatActionError } from '@/lib/action-error'

const DURATIONS = [
  { days: 1, label: '1 Hari' },
  { days: 3, label: '3 Hari' },
  { days: 7, label: '7 Hari (1 Minggu)' },
  { days: 14, label: '14 Hari (2 Minggu)' },
  { days: 30, label: '30 Hari (1 Bulan)' },
]

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

const STATUS_LABELS: Record<AdminPromotionItem['status'], string> = {
  pending: 'Menunggu Persetujuan',
  active: 'Aktif Tayang',
  paused: 'Dijeda',
  rejected: 'Ditolak (Saldo Kembali)',
  expired: 'Selesai / Kedaluwarsa',
}

export function AdminPromoPanel() {
  const [enabled, setEnabled] = useState(true)
  const [requireApproval, setRequireApproval] = useState(false)
  const [dailyCost, setDailyCost] = useState('2000')
  const [maxSlots, setMaxSlots] = useState('4')
  const [discounts, setDiscounts] = useState<Record<string, number>>({
    '1': 0, '3': 10, '7': 20, '14': 30, '30': 40,
  })
  const [items, setItems] = useState<AdminPromotionItem[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function loadAll() {
    try {
      const [s, list] = await Promise.all([getPromoSettings(), getAdminPromotions()])
      setEnabled(s.enabled)
      setRequireApproval(s.requireApproval)
      setDailyCost(String(s.dailyCost))
      setMaxSlots(String(s.maxSlots))
      setDiscounts(s.discounts)
      setItems(list)
    } catch {
      // Ignore if not admin
    }
  }

  useEffect(() => {
    void loadAll()
  }, [])

  const parsedDaily = Math.max(0, Math.floor(Number(dailyCost) || 0))
  function previewPrice(days: number) {
    const gross = parsedDaily * days
    const pct = Math.min(100, Math.max(0, Math.floor(Number(discounts[String(days)]) || 0)))
    const finalCost = Math.max(0, Math.round((gross * (100 - pct)) / 100))
    return { gross, pct, finalCost }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const res = await updatePromoSettings({
        enabled,
        requireApproval,
        dailyCost: parsedDaily,
        maxSlots: Math.max(1, Math.min(20, Math.floor(Number(maxSlots) || 4))),
        discounts,
      })
      if (!res.ok) {
        setMsg(res.error)
      } else {
        setMsg('Pengaturan iklan grup/halaman berhasil disimpan.')
        await loadAll()
      }
    } catch (err) {
      setMsg(formatActionError(err, 'Gagal menyimpan pengaturan iklan grup/halaman.'))
    } finally {
      setBusy(false)
    }
  }

  async function handleModerate(promoId: string, action: 'approve' | 'pause' | 'resume' | 'reject' | 'delete') {
    setBusy(true)
    setMsg('')
    try {
      const res = await moderatePromotion({ promoId, action })
      if (!res.ok) {
        setMsg(res.error)
      } else {
        setMsg(
          action === 'reject'
            ? 'Iklan ditolak dan saldo Rupiah dikembalikan ke pemilik.'
            : action === 'approve'
              ? 'Iklan disetujui dan langsung tayang.'
              : action === 'pause'
                ? 'Iklan dijeda.'
                : action === 'resume'
                  ? 'Iklan dilanjutkan.'
                  : 'Iklan dihapus.',
        )
        await loadAll()
      }
    } catch (err) {
      setMsg(formatActionError(err, 'Gagal memproses iklan.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hc-stack" style={{ marginTop: 16 }}>
      <form className="hc-card hc-field-stack" onSubmit={(e) => void handleSave(e)}>
        <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Megaphone size={16} /> Pengaturan Iklan Grup &amp; Halaman
        </h3>
        <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
          Atur tarif per hari, diskon durasi, batas slot tampil di menu Grup/Halaman, dan apakah perlu persetujuan admin.
        </p>

        {msg && <div className="hc-alert">{msg}</div>}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Aktifkan fitur iklan grup &amp; halaman
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
            Wajib persetujuan admin sebelum tayang
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <label>
            Tarif per Hari (Rp)
            <input type="number" min={0} value={dailyCost} onChange={(e) => setDailyCost(e.target.value)} />
          </label>
          <label>
            Maksimal Slot Tampil (1–20)
            <input type="number" min={1} max={20} value={maxSlots} onChange={(e) => setMaxSlots(e.target.value)} />
          </label>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border, #e2e8f0)' }}>
                <th style={{ padding: '6px 8px' }}>Durasi</th>
                <th style={{ padding: '6px 8px' }}>Diskon (%)</th>
                <th style={{ padding: '6px 8px' }}>Harga Akhir</th>
              </tr>
            </thead>
            <tbody>
              {DURATIONS.map((d) => {
                const info = previewPrice(d.days)
                return (
                  <tr key={d.days} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '6px 8px' }}>{d.label}</td>
                    <td style={{ padding: '6px 8px' }}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={discounts[String(d.days)] ?? 0}
                        onChange={(e) =>
                          setDiscounts((prev) => ({ ...prev, [String(d.days)]: Number(e.target.value) }))
                        }
                        style={{ width: 72, padding: '4px 6px' }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      {info.pct > 0 && info.gross > 0 && (
                        <span style={{ textDecoration: 'line-through', color: '#64748b', marginRight: 6, fontSize: 12 }}>
                          {rupiah(info.gross)}
                        </span>
                      )}
                      <strong>{info.finalCost === 0 ? 'Gratis' : rupiah(info.finalCost)}</strong>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>
          Simpan Pengaturan Iklan Grup/Halaman
        </button>
      </form>

      <div className="hc-card hc-field-stack">
        <h3 style={{ margin: 0 }}>Daftar Iklan Grup &amp; Halaman ({items.length})</h3>
        {items.length === 0 ? (
          <p className="hc-muted" style={{ margin: 0 }}>Belum ada iklan grup atau halaman.</p>
        ) : (
          <ul className="hc-list">
            {items.map((item) => (
              <li key={item.id} className="hc-list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong>
                    [{item.entityType === 'page' ? 'Halaman' : 'Grup'}] {item.title}
                  </strong>
                  <div className="hc-muted">
                    {item.durationDays} hari · {rupiah(item.cost)} · <strong>{STATUS_LABELS[item.status]}</strong>
                    {item.status !== 'pending' && item.expiresAt ? ` · Berakhir: ${new Date(item.expiresAt).toLocaleString('id-ID')}` : ''}
                  </div>
                </div>
                <div className="hc-row-actions">
                  {item.status === 'pending' && (
                    <>
                      <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleModerate(item.id, 'approve')}>
                        <Check size={13} /> Setujui
                      </button>
                      <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleModerate(item.id, 'reject')}>
                        <X size={13} /> Tolak &amp; Refund
                      </button>
                    </>
                  )}
                  {item.status === 'active' && (
                    <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleModerate(item.id, 'pause')}>
                      <Pause size={13} /> Jeda
                    </button>
                  )}
                  {item.status === 'paused' && (
                    <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleModerate(item.id, 'resume')}>
                      <Play size={13} /> Lanjutkan
                    </button>
                  )}
                  <button type="button" className="hc-icon-danger" disabled={busy} onClick={() => void handleModerate(item.id, 'delete')} aria-label="Hapus iklan">
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
