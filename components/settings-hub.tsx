'use client'

import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useState } from 'react'
import {
  Bell,
  Check,
  ChevronRight,
  Copy,
  HardDrive,
  MessageSquare,
  Music,
  Palette,
  Save,
  ShieldCheck,
  User,
  Volume2,
  X,
} from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { LocalBackupPanel } from '@/components/local-backup-panel'
import { ChatThemePanel } from '@/components/chat-theme-panel'
import { SecuritySettingsPanel } from '@/components/security-settings-panel'
import { RbtSettingsPanel } from '@/components/rbt-settings-panel'
import { updateUserSettings, type UserSettingsData } from '@/app/actions/features'
import { updateUserAvatar } from '@/app/actions/upgrades'
import { playChirpReceiveSound, playCommentNotificationSound, playGiftNotificationSound, playGroupNotificationSound, playWalletNotificationSound, startRingbackTone, startRingtone, stopRingbackTone, stopRingtone } from '@/lib/sound-alerts'

type SettingsSectionId = 'profile' | 'notifications' | 'rbt' | 'chat' | 'security' | 'theme' | 'backup'

type SettingsMenuItem = {
  id: SettingsSectionId
  title: string
  description: string
  icon: ReactNode
  iconBg: string
  iconColor: string
}

const VALID_SECTIONS: SettingsSectionId[] = [
  'profile',
  'notifications',
  'rbt',
  'chat',
  'security',
  'theme',
  'backup',
]

function isValidSection(value: string | null): value is SettingsSectionId {
  return value !== null && VALID_SECTIONS.includes(value as SettingsSectionId)
}

function getFontSizeLabel(size: string) {
  if (size === 'small') return 'Kecil'
  if (size === 'large') return 'Besar'
  return 'Sedang'
}

export function SettingsHub({ initial, initialAvatar = '' }: { initial: UserSettingsData; initialAvatar?: string }) {
  const [form, setForm] = useState<UserSettingsData>(initial)
  const [avatar, setAvatar] = useState(initialAvatar)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const tab = params.get('tab')
    const hash = window.location.hash.replace('#', '')
    if (isValidSection(tab)) {
      setActiveSection(tab)
    } else if (isValidSection(hash)) {
      setActiveSection(hash)
    }
  }, [])

  useEffect(() => {
    if (!activeSection) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeSection()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [activeSection])

  function openSection(id: SettingsSectionId) {
    setMessage('')
    setActiveSection(id)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', id)
    window.history.replaceState(null, '', url.toString())
  }

  function closeSection() {
    setActiveSection(null)
    setMessage('')
    const url = new URL(window.location.href)
    url.searchParams.delete('tab')
    url.hash = ''
    window.history.replaceState(null, '', url.toString())
  }

  function handleAvatarFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setMessage('Ukuran foto profil maksimal 2 MB.')
      e.target.value = ''
      return
    }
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

  const activeNotifCount = [form.notifyMessages, form.notifyGroups, form.notifyCalls].filter(Boolean).length
  const notifSummary = form.globalSilent
    ? 'Mode senyap aktif'
    : `${activeNotifCount}/3 notifikasi aktif`

  const menuItems: SettingsMenuItem[] = [
    {
      id: 'profile',
      title: 'Profil & Akun',
      description: '',
      icon: <User size={19} />,
      iconBg: '#e6f4f1',
      iconColor: '#0f766e',
    },
    {
      id: 'notifications',
      title: 'Notifikasi & Mode Senyap',
      description: '',
      icon: <Bell size={19} />,
      iconBg: '#eff6ff',
      iconColor: '#2563eb',
    },
    {
      id: 'rbt',
      title: 'Nada Dering Pribadi (RBT)',
      description: '',
      icon: <Music size={19} />,
      iconBg: '#fff1f2',
      iconColor: '#e11d48',
    },
    {
      id: 'chat',
      title: 'Obrolan',
      description: '',
      icon: <MessageSquare size={19} />,
      iconBg: '#f0fdf4',
      iconColor: '#16a34a',
    },
    {
      id: 'security',
      title: 'Keamanan & Akun Google',
      description: '',
      icon: <ShieldCheck size={19} />,
      iconBg: '#fef3c7',
      iconColor: '#d97706',
    },
    {
      id: 'theme',
      title: 'Tema & Tampilan Chat',
      description: '',
      icon: <Palette size={19} />,
      iconBg: '#fae8ff',
      iconColor: '#a21caf',
    },
    {
      id: 'backup',
      title: 'Cadangkan',
      description: '',
      icon: <HardDrive size={19} />,
      iconBg: '#f1f5f9',
      iconColor: '#475569',
    },
  ]

  const currentItem = menuItems.find((item) => item.id === activeSection) ?? null
  const isFormSection =
    activeSection === 'profile' || activeSection === 'notifications' || activeSection === 'chat'

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Pengaturan</h1>
          </div>
        </header>

        {/* Ringkasan profil di atas */}
        <button
          type="button"
          className="hc-card hc-settings-profile-card"
          onClick={() => openSection('profile')}
        >
          <div className="hc-settings-profile-avatar">
            {avatar ? (
              <img src={avatar} alt="" />
            ) : (
              (form.name || 'U').slice(0, 2).toUpperCase()
            )}
          </div>
          <div className="hc-settings-profile-info">
            <strong>{form.name || 'Pengguna HaloChat'}</strong>
            <span>
              {form.username ? `@${form.username}` : form.email}
              {form.about ? ` · ${form.about}` : ''}
            </span>
          </div>
          <span className="hc-settings-profile-action">
            Edit Profil <ChevronRight size={16} />
          </span>
        </button>

        {/* Daftar menu pengaturan */}
        <div className="hc-settings-menu-card">
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="hc-settings-menu-row"
              onClick={() => openSection(item.id)}
            >
              <span
                className="hc-settings-menu-icon"
                style={{ background: item.iconBg, color: item.iconColor }}
              >
                {item.icon}
              </span>
              <span className="hc-settings-menu-text">
                <strong>{item.title}</strong>
                {item.description && <small>{item.description}</small>}
              </span>
              <ChevronRight size={18} className="hc-settings-menu-chevron" />
            </button>
          ))}
        </div>
      </section>

      {/* Popup halaman pengaturan */}
      {activeSection && currentItem && (
        <div
          className="hc-settings-popup-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hc-settings-popup-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSection()
          }}
        >
          <div
            className={`hc-settings-popup halo-anim-modal-in${
              activeSection === 'theme' ? ' is-wide' : ''
            }`}
          >
            <div className="hc-settings-popup-header">
              <div className="hc-settings-popup-heading">
                <span
                  className="hc-settings-menu-icon"
                  style={{ background: currentItem.iconBg, color: currentItem.iconColor }}
                >
                  {currentItem.icon}
                </span>
                <div>
                  <h2 id="hc-settings-popup-title">{currentItem.title}</h2>
                  {currentItem.description && <p>{currentItem.description}</p>}
                </div>
              </div>
              <button
                type="button"
                className="hc-settings-popup-close"
                aria-label="Tutup popup pengaturan"
                onClick={closeSection}
              >
                <X size={18} />
              </button>
            </div>

            {isFormSection ? (
              <form className="hc-settings-popup-form" onSubmit={(e) => void handleSave(e)}>
                <div className="hc-settings-popup-body">
                  {message && <div className="hc-alert">{message}</div>}

                  {activeSection === 'profile' && (
                    <div className="hc-field-stack">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div className="hc-settings-profile-avatar is-lg">
                          {avatar ? (
                            <img src={avatar} alt="" />
                          ) : (
                            (form.name || 'U').slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
                          <small className="hc-muted" style={{ fontWeight: 600 }}>
                            Foto profil (unggah file maks. 2 MB)
                          </small>
                          <input type="file" accept="image/*" onChange={handleAvatarFile} />
                        </div>
                      </div>
                      <label>
                        Nama tampilan
                        <input
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                        />
                      </label>
                      <label>
                        Username akun (URL profil)
                        <input
                          placeholder="mis. budi-santoso"
                          value={form.username}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              username: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                            })
                          }
                        />
                        {form.username && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <small className="hc-muted" style={{ fontWeight: 400 }}>
                              Tautan profil:{' '}
                              <a
                                href={`/${form.username}`}
                                style={{ color: 'var(--primary)', fontWeight: 600 }}
                              >
                                /{form.username}
                              </a>
                            </small>
                            <button
                              type="button"
                              className="hc-btn-small"
                              aria-label="Salin link profil"
                              onClick={() => {
                                const url = `${window.location.origin}/${form.username}`
                                void navigator.clipboard?.writeText(url).then(() => {
                                  setCopiedLink(true)
                                  window.setTimeout(() => setCopiedLink(false), 1800)
                                })
                              }}
                            >
                              {copiedLink ? (
                                <>
                                  <Check size={13} /> Tersalin
                                </>
                              ) : (
                                <>
                                  <Copy size={13} /> Salin Link
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </label>
                      <label>
                        Email akun
                        <input value={form.email} disabled />
                      </label>
                      <label>
                        Nomor ponsel (untuk sinkron kontak)
                        <input
                          placeholder="+62812..."
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        />
                      </label>
                      <label>
                        Info / Bio
                        <input
                          value={form.about}
                          onChange={(e) => setForm({ ...form, about: e.target.value })}
                        />
                      </label>
                    </div>
                  )}

                  {activeSection === 'notifications' && (
                    <div className="hc-field-stack">
                      <label className="hc-toggle-row">
                        <span>Notifikasi pesan pribadi</span>
                        <input
                          type="checkbox"
                          checked={form.notifyMessages}
                          onChange={(e) => setForm({ ...form, notifyMessages: e.target.checked })}
                        />
                      </label>
                      <label className="hc-toggle-row">
                        <span>Notifikasi pesan grup</span>
                        <input
                          type="checkbox"
                          checked={form.notifyGroups}
                          onChange={(e) => setForm({ ...form, notifyGroups: e.target.checked })}
                        />
                      </label>
                      <label className="hc-toggle-row">
                        <span>Notifikasi panggilan suara & video</span>
                        <input
                          type="checkbox"
                          checked={form.notifyCalls}
                          onChange={(e) => setForm({ ...form, notifyCalls: e.target.checked })}
                        />
                      </label>
                      <label className="hc-toggle-row">
                        <span>Mode senyap global (matikan semua suara)</span>
                        <input
                          type="checkbox"
                          checked={form.globalSilent}
                          onChange={(e) => setForm({ ...form, globalSilent: e.target.checked })}
                        />
                      </label>
                      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 4 }}>
                        <small className="hc-muted" style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>
                          Uji suara notifikasi
                        </small>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button type="button" className="hc-btn-small" onClick={() => playChirpReceiveSound()}>
                            <Volume2 size={14} /> Pesan Pribadi
                          </button>
                          <button type="button" className="hc-btn-small" onClick={() => playGroupNotificationSound()}>
                            <Volume2 size={14} /> Pesan Grup
                          </button>
                          <button type="button" className="hc-btn-small" onClick={() => playCommentNotificationSound()}>
                            <Volume2 size={14} /> Komentar / Umum
                          </button>
                          <button type="button" className="hc-btn-small" onClick={() => playGiftNotificationSound()}>
                            <Volume2 size={14} /> Gift Masuk
                          </button>
                          <button type="button" className="hc-btn-small" onClick={() => playWalletNotificationSound()}>
                            <Volume2 size={14} /> Deposit / Penarikan
                          </button>
                          <button
                            type="button"
                            className="hc-btn-small"
                            onClick={() => {
                              stopRingbackTone()
                              startRingtone()
                              window.setTimeout(() => stopRingtone(), 3000)
                            }}
                          >
                            <Volume2 size={14} /> Panggilan Masuk
                          </button>
                          <button
                            type="button"
                            className="hc-btn-small"
                            onClick={() => {
                              stopRingtone()
                              startRingbackTone()
                              window.setTimeout(() => stopRingbackTone(), 3000)
                            }}
                          >
                            <Volume2 size={14} /> Panggilan Keluar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeSection === 'chat' && (
                    <div className="hc-field-stack">
                      <label className="hc-toggle-row">
                        <span>Tombol Enter untuk mengirim pesan</span>
                        <input
                          type="checkbox"
                          checked={form.enterToSend}
                          onChange={(e) => setForm({ ...form, enterToSend: e.target.checked })}
                        />
                      </label>
                      <label>
                        Ukuran teks
                        <select
                          value={form.fontSize}
                          onChange={(e) => setForm({ ...form, fontSize: e.target.value })}
                        >
                          <option value="small">Kecil</option>
                          <option value="normal">Sedang (Standar)</option>
                          <option value="large">Besar</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                <div className="hc-settings-popup-footer">
                  <button
                    type="button"
                    className="hc-btn-small"
                    onClick={closeSection}
                  >
                    Tutup
                  </button>
                  <button
                    className="hc-btn-primary"
                    type="submit"
                    disabled={saving}
                  >
                    <Save size={16} /> {saving ? 'Menyimpan…' : 'Simpan Pengaturan'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="hc-settings-popup-body hc-settings-popup-embed">
                {activeSection === 'security' && <SecuritySettingsPanel />}
                {activeSection === 'rbt' && (
                  <div className="hc-settings-popup-flat">
                    <RbtSettingsPanel />
                  </div>
                )}
                {activeSection === 'theme' && (
                  <div className="hc-settings-popup-flat">
                    <ChatThemePanel />
                  </div>
                )}
                {activeSection === 'backup' && (
                  <div className="hc-settings-popup-flat">
                    <LocalBackupPanel />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
