'use client'

import { type ChangeEvent, useEffect, useState } from 'react'
import { Music, Save, Trash2 } from 'lucide-react'
import { deleteMyRbt, getMyRbt, saveMyRbt } from '@/app/actions/rbt'

const MAX_FILE_BYTES = 500 * 1024 // 500 KB

export function RbtSettingsPanel() {
  const [enabled, setEnabled] = useState(true)
  const [title, setTitle] = useState('')
  const [audioDataUrl, setAudioDataUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    let active = true
    getMyRbt()
      .then((res) => {
        if (!active) return
        setEnabled(res.enabled)
        setTitle(res.title)
        setAudioDataUrl(res.audioDataUrl)
      })
      .catch(() => {
        if (active) setErr('Gagal memuat pengaturan nada dering pribadi.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setMsg('')
    setErr('')

    if (!file.type.startsWith('audio/')) {
      setErr('File harus berupa audio (MP3, WAV, M4A, atau OGG).')
      e.target.value = ''
      return
    }

    if (file.size > MAX_FILE_BYTES) {
      setErr('Ukuran file audio maksimal 500 KB.')
      e.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAudioDataUrl(reader.result)
        setEnabled(true)
        if (!title.trim()) {
          setTitle(file.name.replace(/\.[^/.]+$/, '').slice(0, 80))
        }
        setMsg('Audio berhasil dimuat. Klik Simpan RBT untuk mengaktifkan.')
      }
    }
    reader.onerror = () => {
      setErr('Gagal membaca file audio.')
    }
    reader.readAsDataURL(file)
  }

  async function handleSave() {
    setBusy(true)
    setMsg('')
    setErr('')
    try {
      const res = await saveMyRbt({ enabled, title, audioDataUrl })
      setEnabled(res.data.enabled)
      setTitle(res.data.title)
      setAudioDataUrl(res.data.audioDataUrl)
      setMsg(
        res.data.enabled
          ? 'Nada dering pribadi (RBT) berhasil disimpan & aktif untuk penelepon.'
          : 'Pengaturan nada dering pribadi disimpan (nonaktif).',
      )
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan nada dering pribadi.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    setBusy(true)
    setMsg('')
    setErr('')
    try {
      await deleteMyRbt()
      setEnabled(true)
      setTitle('')
      setAudioDataUrl('')
      setMsg('Nada dering pribadi berhasil dihapus. Penelepon akan mendengar nada standar.')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menghapus nada dering pribadi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hc-card hc-field-stack">
      <h3><Music size={16} /> Nada Dering Pribadi (RBT)</h3>
      <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
        Unggah musik atau nada dering favoritmu. Saat pengguna lain memanggilmu (suara atau video), mereka akan mendengar nada dering ini selagi menunggu panggilan dijawab.
      </p>

      {msg && <div className="hc-alert">{msg}</div>}
      {err && (
        <div
          className="hc-alert"
          style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
        >
          {err}
        </div>
      )}

      {loading ? (
        <p className="hc-muted">Memuat pengaturan RBT…</p>
      ) : (
        <>
          <label className="hc-toggle-row">
            <span>Aktifkan nada dering pribadi untuk penelepon</span>
            <input
              type="checkbox"
              checked={enabled}
              disabled={!audioDataUrl || busy}
              onChange={(e) => setEnabled(e.target.checked)}
            />
          </label>

          <label>
            Unggah file nada / musik (MP3, WAV, M4A, OGG · maks. 500 KB)
            <input type="file" accept="audio/*" onChange={handleFileChange} disabled={busy} />
          </label>

          <label>
            Nama / Judul RBT
            <input
              placeholder="mis. Lagu Favorit Saya"
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
            />
          </label>

          {audioDataUrl && (
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                border: '1px solid var(--border)',
                background: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <small className="hc-muted" style={{ fontWeight: 600 }}>
                Pratinjau: {title || 'Nada Dering Pribadi'}
              </small>
              <audio controls loop src={audioDataUrl} style={{ width: '100%' }} />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="hc-btn-primary"
              disabled={busy}
              onClick={() => void handleSave()}
            >
              <Save size={15} /> {busy ? 'Menyimpan…' : 'Simpan RBT'}
            </button>
            {audioDataUrl && (
              <button
                type="button"
                className="hc-btn-small"
                disabled={busy}
                onClick={() => void handleDelete()}
                style={{ color: '#991b1b', borderColor: '#fca5a5' }}
              >
                <Trash2 size={14} /> Hapus RBT
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
