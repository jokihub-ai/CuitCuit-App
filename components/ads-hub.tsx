'use client'

import { type FormEvent, useState } from 'react'
import { Megaphone, Pause, Play, Trash2 } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { createTextAd, deleteTextAd, getMyAds, toggleAdStatus, type TextAdItem } from '@/app/actions/features'

const PLACEMENT_LABEL: Record<string, string> = {
  all: 'Semua lokasi',
  personal: 'Halaman pribadi / Chat',
  group: 'Grup',
  fanspage: 'Fans Page / Komunitas',
}

export function AdsHub({ initialAds }: { initialAds: TextAdItem[] }) {
  const [ads, setAds] = useState(initialAds)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [targetUrl, setTargetUrl] = useState('')
  const [placement, setPlacement] = useState<'personal' | 'group' | 'fanspage' | 'all'>('all')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function refresh() {
    setAds(await getMyAds())
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      await createTextAd({ title, body, targetUrl, placement })
      setTitle('')
      setBody('')
      setTargetUrl('')
      await refresh()
      setMsg('Iklan teks berhasil dipasang.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal memasang iklan.')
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
            <h1>Pasang Iklan Teks</h1>
            <p>Tampilkan teks iklan Anda di halaman pribadi (chat), grup, atau fans page.</p>
          </div>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        <form className="hc-card hc-field-stack" onSubmit={(e) => void handleCreate(e)}>
          <h3><Megaphone size={16} /> Buat Iklan Baru</h3>
          <label>Judul iklan<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required /></label>
          <label>Teks iklan<input value={body} onChange={(e) => setBody(e.target.value)} maxLength={220} required /></label>
          <label>Tautan tujuan (opsional, https://...)<input type="url" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://contoh.com" /></label>
          <label>Lokasi tampil
            <select value={placement} onChange={(e) => setPlacement(e.target.value as 'personal' | 'group' | 'fanspage' | 'all')}>
              <option value="all">Semua (Pribadi, Grup & Fans Page)</option>
              <option value="personal">Halaman Pribadi / Chat</option>
              <option value="group">Grup</option>
              <option value="fanspage">Fans Page / Komunitas</option>
            </select>
          </label>
          <button className="hc-btn-primary hc-self-start" type="submit" disabled={busy}>Pasang Iklan</button>
        </form>

        <div className="hc-card">
          <h3>Iklan Saya ({ads.length})</h3>
          {ads.length === 0 ? (
            <p className="hc-muted">Belum ada iklan terpasang.</p>
          ) : (
            <ul className="hc-list">
              {ads.map((ad) => (
                <li key={ad.id} className="hc-list-row">
                  <div>
                    <strong>{ad.title}</strong>
                    <div className="hc-muted">{ad.body}</div>
                    <div className="hc-muted">{PLACEMENT_LABEL[ad.placement] ?? ad.placement} · Status: {ad.status}</div>
                  </div>
                  <div className="hc-row-actions">
                    <button
                      type="button"
                      className="hc-btn-small"
                      onClick={async () => { await toggleAdStatus(ad.id); await refresh() }}
                    >
                      {ad.status === 'active' ? <><Pause size={13} /> Jeda</> : <><Play size={13} /> Aktifkan</>}
                    </button>
                    <button
                      type="button"
                      className="hc-icon-danger"
                      onClick={async () => { await deleteTextAd(ad.id); await refresh() }}
                      aria-label="Hapus iklan"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}
