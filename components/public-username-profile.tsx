'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AtSign, Check, Copy, Link2, LogIn, Mail, MessageCircle, Phone, User } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { startConversation } from '@/app/actions/chat'

type ProfileData = {
  id: string
  name: string
  username: string
  profileUrl: string
  email: string
  phone: string
  image: string | null
  about: string
  isSelf: boolean
  isSignedIn: boolean
}

export function PublicUsernameProfile({ profile }: { profile: ProfileData }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)

  async function handleChat() {
    setBusy(true)
    setMsg('')
    try {
      await startConversation(profile.id)
      router.push('/')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal membuka obrolan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCopyLink() {
    const fullUrl = profile.profileUrl.startsWith('http')
      ? profile.profileUrl
      : `${window.location.origin}/${profile.username}`
    try {
      await navigator.clipboard.writeText(fullUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setMsg('Gagal menyalin tautan profil.')
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <div className="hc-card hc-field-stack" style={{ maxWidth: 560, padding: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10 }}>
            <div
              style={{
                width: 84,
                height: 84,
                borderRadius: 999,
                overflow: 'hidden',
                background: '#e6f4f1',
                display: 'grid',
                placeItems: 'center',
                fontSize: 28,
                fontWeight: 700,
                color: '#108b78',
                border: '3px solid #d4e8e3',
              }}
            >
              {profile.image ? (
                <img src={profile.image} alt={profile.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                profile.name.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <h1 style={{ margin: '2px 0 4px', fontSize: 22 }}>{profile.name}</h1>
              <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <AtSign size={13} />
                <span>{profile.username}</span>
              </div>
            </div>
          </div>

          <ul className="hc-list" style={{ marginTop: 4 }}>
            <li className="hc-list-row">
              <div style={{ minWidth: 0 }}>
                <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                  <User size={13} /> Nama
                </div>
                <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{profile.name}</div>
              </div>
            </li>

            <li className="hc-list-row">
              <div style={{ minWidth: 0 }}>
                <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                  <AtSign size={13} /> Username
                </div>
                <div style={{ fontWeight: 600 }}>@{profile.username}</div>
              </div>
            </li>

            <li className="hc-list-row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                  <Link2 size={13} /> Link Profil
                </div>
                <div style={{ fontWeight: 600, color: 'var(--primary)', wordBreak: 'break-all' }}>
                  {profile.profileUrl}
                </div>
              </div>
              <button
                type="button"
                className="hc-btn-small"
                aria-label="Salin link profil"
                onClick={() => void handleCopyLink()}
                style={{ flexShrink: 0 }}
              >
                {copied ? <><Check size={14} /> Tersalin</> : <><Copy size={14} /> Salin</>}
              </button>
            </li>

            <li className="hc-list-row">
              <div style={{ minWidth: 0 }}>
                <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                  <Mail size={13} /> Email
                </div>
                <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{profile.email || '-'}</div>
              </div>
            </li>

            <li className="hc-list-row">
              <div style={{ minWidth: 0 }}>
                <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                  <Phone size={13} /> No HP
                </div>
                <div style={{ fontWeight: 600 }}>{profile.phone || '-'}</div>
              </div>
            </li>

            <li className="hc-list-row">
              <div style={{ minWidth: 0 }}>
                <div className="hc-muted" style={{ fontSize: 11 }}>Bio</div>
                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {profile.about || 'Halo! Saya menggunakan Cuit Cuit.'}
                </div>
              </div>
            </li>
          </ul>

          {msg && <div className="hc-alert">{msg}</div>}

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 }}>
            {profile.isSelf ? (
              <Link className="hc-btn-primary" href="/settings">Edit Profil &amp; Username</Link>
            ) : profile.isSignedIn ? (
              <button type="button" className="hc-btn-primary" disabled={busy} onClick={() => void handleChat()}>
                <MessageCircle size={15} /> {busy ? 'Membuka…' : 'Kirim Pesan'}
              </button>
            ) : (
              <Link className="hc-btn-primary" href="/sign-in">
                <LogIn size={15} /> Masuk untuk Kirim Pesan
              </Link>
            )}
            <Link className="hc-btn-small" href="/">Kembali ke Beranda</Link>
          </div>
        </div>
      </section>
    </main>
  )
}
