'use client'

import { useEffect, useState } from 'react'
import { Download, HardDrive, Trash2 } from 'lucide-react'
import {
  deleteLocalBackup,
  downloadLocalBackup,
  getBackupMeta,
  listLocalBackups,
  runLocalBackup,
  setBackupMeta,
} from '@/lib/local-backup'

type BackupSummary = Awaited<ReturnType<typeof listLocalBackups>>[number]

function formatTime(iso: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

export function LocalBackupPanel() {
  const [backups, setBackups] = useState<BackupSummary[]>([])
  const [autoEnabled, setAutoEnabled] = useState(true)
  const [lastAutoDate, setLastAutoDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function refresh() {
    const [list, meta] = await Promise.all([listLocalBackups(), getBackupMeta()])
    setBackups(list)
    setAutoEnabled(meta.autoBackupEnabled)
    setLastAutoDate(meta.lastAutoBackupDate)
  }

  useEffect(() => {
    void refresh().catch(() => undefined)
  }, [])

  async function handleToggleAuto(next: boolean) {
    setAutoEnabled(next)
    await setBackupMeta({ lastAutoBackupDate: lastAutoDate, autoBackupEnabled: next })
    setMsg(next ? 'Backup otomatis harian pukul 00.00 diaktifkan.' : 'Backup otomatis harian dinonaktifkan.')
  }

  async function handleManualBackup() {
    setBusy(true)
    setMsg('')
    try {
      const res = await runLocalBackup('manual')
      await refresh()
      if (res) {
        setMsg(`Backup lokal berhasil disimpan di perangkat (${res.stats.messages + res.stats.groupMessages} pesan, ${res.stats.mediaFiles} file/voice/video).`)
      } else {
        setMsg('Tidak ada data backup yang dapat diambil.')
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal membuat backup lokal.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hc-card hc-field-stack" style={{ marginTop: 16 }}>
      <h3><HardDrive size={16} /> Backup Lokal di Perangkat (Tidak Diunggah ke Hosting)</h3>
      <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
        Semua riwayat pesan, file, pesan suara, dan video dicadangkan langsung ke penyimpanan perangkat Anda (IndexedDB) tanpa diunggah ke server/hosting.
      </p>

      <label className="hc-toggle-row">
        <span>Backup otomatis setiap hari pukul 00.00 (waktu perangkat)</span>
        <input
          type="checkbox"
          checked={autoEnabled}
          onChange={(e) => void handleToggleAuto(e.target.checked)}
        />
      </label>

      {lastAutoDate && (
        <small className="hc-muted">Backup otomatis terakhir: {lastAutoDate} · Jadwal berikutnya: 00.00</small>
      )}

      {msg && <div className="hc-alert">{msg}</div>}

      <button type="button" className="hc-btn-primary hc-self-start" disabled={busy} onClick={() => void handleManualBackup()}>
        <HardDrive size={15} /> {busy ? 'Mencadangkan ke perangkat…' : 'Backup Sekarang ke Perangkat'}
      </button>

      {backups.length === 0 ? (
        <p className="hc-muted">Belum ada backup tersimpan di perangkat ini.</p>
      ) : (
        <ul className="hc-list">
          {backups.map((b) => (
            <li key={b.id} className="hc-list-row">
              <div>
                <strong>{formatTime(b.createdAt)} · {b.reason === 'auto_00:00' ? 'Otomatis 00.00' : 'Manual'}</strong>
                <div className="hc-muted">
                  {b.stats.messages} pesan pribadi · {b.stats.groupMessages} pesan grup · {b.stats.mediaFiles} file/voice/video · {b.stats.callLogs} log panggilan
                </div>
              </div>
              <div className="hc-row-actions">
                <button
                  type="button"
                  className="hc-btn-small"
                  onClick={() => void downloadLocalBackup(b.id)}
                  title="Unduh file backup ke perangkat"
                >
                  <Download size={14} /> Unduh
                </button>
                <button
                  type="button"
                  className="hc-icon-danger"
                  onClick={async () => {
                    await deleteLocalBackup(b.id)
                    await refresh()
                  }}
                  aria-label="Hapus backup"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
