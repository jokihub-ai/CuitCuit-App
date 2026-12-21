'use client'

import { type ChangeEvent, type FormEvent, useState } from 'react'
import { Bell, Lock, MessageSquare, Save, User } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { LocalBackupPanel } from '@/components/local-backup-panel'
import { ChatThemePanel } from '@/components/chat-theme-panel'
import { updateUserSettings, type UserSettingsData } from '@/app/actions/features'
import { updateUserAvatar } from '@/app/actions/upgrades'

export function SettingsHub({ initial, initialAvatar = '' }: { initial: UserSettingsData; initialAvatar?: string }) {
  const [form, setForm] = useState<UserSettingsData>(initial)
  const [avatar, setAvatar] = useState(initialAvatar)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  function handleAvatarFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 350_000) {
      setMessage('Ukuran foto profil maksimal 2 MB.')
      return
    }
    if (file.size > 2 * 1024 * 1024) { setMessage('Ukuran foto profil maksimal 2 MB.'); e.target.value = ''; return }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatar(reader.result)
    }
    reader.readAsDataURL(file)
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      await Promise.all([updateUserSettings(form), updateUserAvatar(avatar)])
      setMessage('Pengaturan dan foto profil berhasil disimpan.')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Pengaturan</h1>
            <p>Atur profil, privasi, notifikasi, dan tampilan obrolan.</p>
          </div>
        </header>

        {message && <div className="hc-alert">{message}</div>}

        <form className="hc-stack" onSubmit={(e) => void handleSave(e)}>
          <div className="hc-card">
            <h3><User size={16} /> Profil & Akun</h3>
            <div className="hc-field-stack">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 64, height: 64, borderRadius: 999, overflow: 'hidden', background: '#e6f4f1', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#108b78', flexShrink: 0, border: '2px solid #d4e8e3' }}>
                  {avatar ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : form.name.slice(0, 2).toUpperCase()}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                  <input placeholder="URL foto profil (https://...)" value={avatar.startsWith('data:') ? '' : avatar} onChange={(e) => setAvatar(e.target.value)} />
                  <input type="file" accept="image/*" onChange={handleAvatarFile} />
                </div>
              </div>
              <label>
                Nama tampilan
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label>
                Username akun (URL profil)
                <input
                  placeholder="mis. budi-santoso"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
                />
                {form.username && (
                  <small className="hc-muted" style={{ fontWeight: 400 }}>
                    Tautan profil: <a href={`/${form.username}`} style={{ color: 'var(--primary)', fontWeight: 600 }}>/{form.username}</a>
                  </small>
                )}
              </label>
              <label>
                Email akun
                <input value={form.email} disabled />
              </label>
              <label>
                Nomor ponsel (untuk sinkron kontak)
                <input placeholder="+62812..." value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </label>
              <label>
                Info / Bio
                <input value={form.about} onChange={(e) => setForm({ ...form, about: e.target.value })} />
              </label>
            </div>
          </div>

          <div className="hc-card">
            <h3><Lock size={16} /> Privasi</h3>
            <div className="hc-field-stack">
              <label>
                Terakhir dilihat & Online
                <select value={form.lastSeenPrivacy} onChange={(e) => setForm({ ...form, lastSeenPrivacy: e.target.value })}>
                  <option value="everyone">Semua orang</option>
                  <option value="contacts">Kontak saya</option>
                  <option value="nobody">Tidak ada</option>
                </select>
              </label>
              <label>
                Foto profil
                <select value={form.photoPrivacy} onChange={(e) => setForm({ ...form, photoPrivacy: e.target.value })}>
                  <option value="everyone">Semua orang</option>
                  <option value="contacts">Kontak saya</option>
                  <option value="nobody">Tidak ada</option>
                </select>
              </label>
              <label className="hc-toggle-row">
                <span>Laporan dibaca (centang biru)</span>
                <input type="checkbox" checked={form.readReceipts} onChange={(e) => setForm({ ...form, readReceipts: e.target.checked })} />
              </label>
            </div>
          </div>

          <div className="hc-card">
            <h3><Bell size={16} /> Notifikasi & Mode Senyap</h3>
            <div className="hc-field-stack">
              <label className="hc-toggle-row">
                <span>Notifikasi pesan pribadi</span>
                <input type="checkbox" checked={form.notifyMessages} onChange={(e) => setForm({ ...form, notifyMessages: e.target.checked })} />
              </label>
              <label className="hc-toggle-row">
                <span>Notifikasi pesan grup</span>
                <input type="checkbox" checked={form.notifyGroups} onChange={(e) => setForm({ ...form, notifyGroups: e.target.checked })} />
              </label>
              <label className="hc-toggle-row">
                <span>Notifikasi panggilan suara & video</span>
                <input type="checkbox" checked={form.notifyCalls} onChange={(e) => setForm({ ...form, notifyCalls: e.target.checked })} />
              </label>
              <label className="hc-toggle-row">
                <span>Mode senyap global (matikan semua suara)</span>
                <input type="checkbox" checked={form.globalSilent} onChange={(e) => setForm({ ...form, globalSilent: e.target.checked })} />
              </label>
            </div>
          </div>

          <div className="hc-card">
            <h3><MessageSquare size={16} /> Obrolan</h3>
            <div className="hc-field-stack">
              <label className="hc-toggle-row">
                <span>Tombol Enter untuk mengirim pesan</span>
                <input type="checkbox" checked={form.enterToSend} onChange={(e) => setForm({ ...form, enterToSend: e.target.checked })} />
              </label>
              <label>
                Ukuran teks
                <select value={form.fontSize} onChange={(e) => setForm({ ...form, fontSize: e.target.value })}>
                  <option value="small">Kecil</option>
                  <option value="normal">Sedang (Standar)</option>
                  <option value="large">Besar</option>
                </select>
              </label>
            </div>
          </div>

          <button className="hc-btn-primary hc-self-start" type="submit" disabled={saving}>
            <Save size={16} /> {saving ? 'Menyimpan…' : 'Simpan Pengaturan'}
          </button>
        </form>
        <ChatThemePanel />
        <LocalBackupPanel />
      </section>
    </main>
  )
}
