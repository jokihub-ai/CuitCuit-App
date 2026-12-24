'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { Film, Pause, Play, Plus, Trash2 } from 'lucide-react'
import {
  createAdminVideoAd,
  deleteAdminVideoAd,
  getAdminVideoAds,
  setAdminVideoAdStatus,
  type VideoAdItem,
} from '@/app/actions/coins'

function rupiah(n: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu',
  active: 'Aktif',
  paused: 'Dijeda',
  rejected: 'Ditolak',
  completed: 'Selesai',
}

export function AdminVideoAdsPanel() {
  const [ads, setAds] = useState<VideoAdItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [targetUrl, setTargetUrl] = useState('')
  const [placement, setPlacement] = useState('all')
  const [durationDays, setDurationDays] = useState('7')
  const [cost, setCost] = useState('0')

  async function refresh() {
    setAds(await getAdminVideoAds())
  }

  useEffect(() => {
    void refresh()
      .catch((e) => setMsg(e instanceof Error ? e.message : 'Gagal memuat iklan video.'))
      .finally(() => setLoading(false))
  }, [])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      await createAdminVideoAd({
        title,
        description,
        videoUrl,
        targetUrl,
        placement,
        durationDays: Number(durationDays),
        cost: Number(cost),
      })
      setTitle('')
      setDescription('')
      setVideoUrl('')
      setTargetUrl('')
      await refresh()
      setMsg('Iklan video baru berhasil ditambahkan dan aktif.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menambahkan iklan video.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hc-stack">
      {msg && <div className="hc-alert">{msg}</div>}

      <form className="hc-card hc-field-stack" onSubmit={(e) => void handleCreate(e)}>
        <h3><Film size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Tambah Iklan Video</h3>
        <p className="hc-muted" style={{ margin: 0 }}>Menu khusus iklan video, terpisah dari pengaturan iklan teks dan deposit Rupiah.</p>
        <label>Judul Iklan Video<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Promo Spesial Akhir Tahun" required /></label>
        <label>Deskripsi Singkat<textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Keterangan singkat yang tampil di bawah video" /></label>
        <label>URL Video (MP4 / WebM)<input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://.../video.mp4" required /></label>
        <label>Tautan Tujuan (Opsional)<input type="url" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://..." /></label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <label>
            Lokasi Tayang
            <select value={placement} onChange={(e) => setPlacement(e.target.value)}>
              <option value="all">Semua Lokasi</option>
              <option value="personal">Chat Pribadi</option>
              <option value="group">Grup</option>
              <option value="page">Halaman / Fans Page</option>
            </select>
          </label>
          <label>Durasi (hari)<input type="number" min={1} value={durationDays} onChange={(e) => setDurationDays(e.target.value)} /></label>
          <label>Biaya (Rp, 0 = Gratis)<input type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} /></label>
        </div>
        <button type="submit" className="hc-btn-primary hc-self-start" disabled={busy}>
          <Plus size={14} /> Publikasikan Iklan Video
        </button>
      </form>

      <div className="hc-card">
        <h3>Daftar Iklan Video ({ads.length})</h3>
        {loading ? (
          <p className="hc-muted">Memuat iklan video…</p>
        ) : ads.length === 0 ? (
          <p className="hc-muted">Belum ada iklan video.</p>
        ) : (
          <ul className="hc-list">
            {ads.map((ad) => (
              <li key={ad.id} className="hc-list-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <strong>{ad.title}</strong>
                  {ad.description && <div className="hc-muted">{ad.description}</div>}
                  <div className="hc-muted">
                    Status: <strong>{STATUS_LABEL[ad.status] ?? ad.status}</strong> · Lokasi: {ad.placement} · {ad.durationDays} hari · {ad.cost > 0 ? rupiah(ad.cost) : 'Gratis'}
                    {ad.expiresAt ? ` · Berakhir: ${new Date(ad.expiresAt).toLocaleString('id-ID')}` : ''}
                  </div>
                  {ad.targetUrl && <div className="hc-muted">Tautan: {ad.targetUrl}</div>}
                  <video
                    src={ad.videoUrl}
                    controls
                    preload="metadata"
                    style={{ width: '100%', maxWidth: 280, maxHeight: 170, borderRadius: 10, marginTop: 8, background: '#0f172a' }}
                  />
                </div>
                <div className="hc-row-actions">
                  {ad.status === 'active' ? (
                    <button
                      type="button"
                      className="hc-btn-small"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true)
                        try {
                          await setAdminVideoAdStatus(ad.id, 'paused')
                          await refresh()
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      <Pause size={13} /> Jeda
                    </button>
                  ) : ad.status !== 'completed' ? (
                    <button
                      type="button"
                      className="hc-btn-small"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true)
                        setMsg('')
                        try {
                          await setAdminVideoAdStatus(ad.id, 'active')
                          await refresh()
                        } catch (err) {
                          setMsg(err instanceof Error ? err.message : 'Gagal mengaktifkan iklan video.')
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      <Play size={13} /> Aktifkan
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="hc-icon-danger"
                    disabled={busy}
                    aria-label="Hapus iklan video"
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await deleteAdminVideoAd(ad.id)
                        await refresh()
                        setMsg('Iklan video dihapus.')
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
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
