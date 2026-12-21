'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AtSign, LogIn, MessageCircle } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { startConversation } from '@/app/actions/chat'

type ProfileData = {
  id: string
  name: string
  username: string
  image: string | null
  about: string
  isSelf: boolean
  isSignedIn: boolean
}

export function PublicUsernameProfile({ profile }: { profile: ProfileData }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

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

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <div className="hc-card hc-field-stack" style={{ maxWidth: 520, alignItems: 'center', textAlign: 'center', padding: 28 }}>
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
            <h1 style={{ margin: '6px 0 4px', fontSize: 22 }}>{profile.name}</h1>
            <div className="hc-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <AtSign size={13} />
              <span>{profile.username}</span>
            </div>
          </div>

          <p className="hc-muted" style={{ margin: '4px 0 0', maxWidth: 380 }}>
            {profile.about || 'Halo! Saya menggunakan Cuit Cuit.'}
          </p>

          {msg && <div className="hc-alert" style={{ width: '100%' }}>{msg}</div>}

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 6 }}>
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
