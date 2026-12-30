'use client'

import { type ChangeEvent, type FormEvent, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ContactRound, MessageCircle, Smartphone, Trash2, User, UserPlus } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { deleteContact, getContacts, syncContacts, type ContactItem } from '@/app/actions/features'
import { startConversation } from '@/app/actions/chat'
import { parseContactFile, pickDeviceContacts } from '@/lib/contact-sync'

export function ContactsHub({ initialContacts }: { initialContacts: ContactItem[] }) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [contacts, setContacts] = useState(initialContacts)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  async function refresh() {
    setContacts(await getContacts())
  }

  async function handleDeviceSync() {
    setStatus('')
    setBusy(true)
    try {
      const picked = await pickDeviceContacts()
      if (!picked.supported) {
        setStatus('Perangkat/browser ini belum membuka daftar kontak langsung. Silakan pilih file kontak (.vcf atau .csv) dari perangkat.')
        fileInputRef.current?.click()
        return
      }
      if (picked.error) {
        setStatus(picked.error)
        return
      }
      if (picked.cancelled || picked.entries.length === 0) {
        setStatus('Tidak ada kontak yang dipilih.')
        return
      }
      const res = await syncContacts(picked.entries)
      await refresh()
      setStatus(`Berhasil menyinkronkan ${res.added} kontak (${res.matched} terhubung ke akun CuitCuit).`)
    } catch {
      setStatus('Sinkronisasi kontak gagal. Coba impor file kontak (.vcf/.csv) atau tambah manual.')
    } finally {
      setBusy(false)
    }
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setStatus('')
    try {
      const entries = await parseContactFile(file)
      if (entries.length === 0) {
        setStatus('Tidak ada kontak valid ditemukan di file tersebut.')
        return
      }
      const res = await syncContacts(entries)
      await refresh()
      setStatus(`Berhasil mengimpor ${res.added} kontak (${res.matched} terhubung ke akun CuitCuit).`)
    } catch {
      setStatus('Gagal membaca file kontak. Gunakan format .vcf atau .csv.')
    } finally {
      setBusy(false)
    }
  }

  async function handleManualAdd(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() && !phone.trim() && !email.trim()) return
    setBusy(true)
    setStatus('')
    try {
      const res = await syncContacts([{ name, phone, email }])
      setName('')
      setPhone('')
      setEmail('')
      await refresh()
      setStatus(res.matched > 0 ? 'Kontak ditambahkan dan cocok dengan pengguna CuitCuit.' : 'Kontak tersimpan.')
    } catch {
      setStatus('Gagal menambahkan kontak.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(id: string) {
    await deleteContact(id)
    await refresh()
  }

  async function handleStartChat(userId: string) {
    await startConversation(userId)
    router.push('/')
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Kontak Ponsel</h1>
            <p>Sinkronkan kontak ponsel atau tambahkan manual untuk menemukan teman di CuitCuit.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".vcf,.csv,text/vcard,text/x-vcard,text/csv"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportFile(e)}
            />
            <button className="hc-btn-primary" type="button" onClick={() => void handleDeviceSync()} disabled={busy}>
              <Smartphone size={16} /> Sinkron Kontak Ponsel
            </button>
          </div>
        </header>

        {status && <div className="hc-alert">{status}</div>}

        <div className="hc-card">
          <h3><UserPlus size={16} /> Tambah Kontak Manual</h3>
          <form className="hc-form-grid" onSubmit={(e) => void handleManualAdd(e)}>
            <input placeholder="Nama kontak" value={name} onChange={(e) => setName(e.target.value)} />
            <input placeholder="Nomor ponsel (mis. +62812...)" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <input type="email" placeholder="Email (opsional)" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="hc-btn-primary" type="submit" disabled={busy}>Simpan</button>
          </form>
        </div>

        <div className="hc-card">
          <h3><ContactRound size={16} /> Daftar Kontak ({contacts.length})</h3>
          {contacts.length === 0 ? (
            <p className="hc-muted">Belum ada kontak tersinkronisasi.</p>
          ) : (
            <ul className="hc-list">
              {contacts.map((c) => (
                <li key={c.id} className="hc-list-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    {c.matchedUserId ? (
                      <span
                        className="avatar avatar-small"
                        style={{ overflow: 'hidden', flexShrink: 0 }}
                      >
                        {c.matchedUserImage ? (
                          <img
                            src={c.matchedUserImage}
                            alt={c.displayName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          (c.matchedUserName || c.displayName || 'U').trim().slice(0, 2).toUpperCase()
                        )}
                      </span>
                    ) : (
                      <span
                        className="avatar avatar-small"
                        style={{ background: '#e5e7eb', color: '#6b7280', flexShrink: 0 }}
                        aria-hidden="true"
                      >
                        <User size={18} />
                      </span>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.displayName}</strong>
                      <div className="hc-muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[c.phone, c.email].filter(Boolean).join(' · ') || 'Tanpa nomor/email'}
                      </div>
                    </div>
                  </div>
                  <div className="hc-row-actions">
                    {c.matchedUserId ? (
                      <button className="hc-btn-small" type="button" onClick={() => void handleStartChat(c.matchedUserId!)}>
                        <MessageCircle size={14} /> Chat
                      </button>
                    ) : c.phone ? (
                      <a
                        href={`sms:${encodeURIComponent(c.phone)}?body=${encodeURIComponent(`Halo ${c.displayName}, yuk gabung ngobrol bareng saya di CuitCuit!`)}`}
                        style={{ color: '#0b8473', fontWeight: 650, fontSize: 13, textDecoration: 'none', padding: '6px 8px' }}
                      >
                        Undang
                      </a>
                    ) : (
                      <span style={{ color: '#0b8473', fontWeight: 650, fontSize: 13, padding: '6px 8px' }}>Undang</span>
                    )}
                    <button className="hc-icon-danger" type="button" onClick={() => void handleDelete(c.id)} aria-label="Hapus kontak">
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
