'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Copy, Gift, LogIn, MessageCircle, Phone, Video } from 'lucide-react'
import { useActiveCall } from '@/components/active-call-provider'
import { AppRail } from '@/components/app-rail'
import { GiftModal } from '@/components/gift-modal'
import { startConversation } from '@/app/actions/chat'

type ProfileData = {
  id: string
  name: string
  username: string
  profileUrl: string
  phone: string
  image: string | null
  about: string
  isSelf: boolean
  isSignedIn: boolean
}

const ACTION_BTN_STYLE: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  padding: '10px 6px',
  borderRadius: 14,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--foreground)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
  textDecoration: 'none',
}

export function PublicUsernameProfile({ profile }: { profile: ProfileData }) {
  const router = useRouter()
  const { startSingleCall } = useActiveCall()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  const [showGift, setShowGift] = useState(false)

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
    <>
      <main className="hc-shell">
        <AppRail />
        <section className="hc-main-area" style={{ alignItems: 'center' }}>
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              borderRadius: 24,
              background: 'var(--background)',
              padding: '28px 18px 22px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 8 }}>
              <div
                style={{
                  width: 88,
                  height: 88,
                  borderRadius: '50%',
                  overflow: 'hidden',
                  background: 'linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 72%, #34d399))',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 30,
                  fontWeight: 700,
                  color: '#ffffff',
                  boxShadow: '0 6px 18px rgba(16, 139, 120, 0.25)',
                }}
              >
                {profile.image ? (
                  <img src={profile.image} alt={profile.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  profile.name.slice(0, 2).toUpperCase()
                )}
              </div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--foreground)' }}>{profile.name}</h1>
              <div style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>@{profile.username}</div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {profile.isSelf ? (
                <>
                  <Link href="/settings" style={ACTION_BTN_STYLE}>Edit Profil</Link>
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => void handleCopyLink()} aria-label="Salin link profil">
                    {copied ? <Check size={19} color="var(--primary)" /> : <Copy size={19} strokeWidth={1.9} />}
                    <span>{copied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </>
              ) : profile.isSignedIn ? (
                <>
                  <button type="button" style={ACTION_BTN_STYLE} disabled={busy} onClick={() => void handleChat()}>
                    <MessageCircle size={19} strokeWidth={1.9} />
                    <span>{busy ? 'Membuka…' : 'Obrolan'}</span>
                  </button>
                  <button
                    type="button"
                    style={ACTION_BTN_STYLE}
                    onClick={() => startSingleCall({ peerId: profile.id, peerName: profile.name, callType: 'voice' })}
                  >
                    <Phone size={19} strokeWidth={1.9} />
                    <span>Suara</span>
                  </button>
                  <button
                    type="button"
                    style={ACTION_BTN_STYLE}
                    onClick={() => startSingleCall({ peerId: profile.id, peerName: profile.name, callType: 'video' })}
                  >
                    <Video size={19} strokeWidth={1.9} />
                    <span>Video</span>
                  </button>
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => setShowGift(true)}>
                    <Gift size={19} strokeWidth={1.9} color="var(--primary)" />
                    <span>Gift</span>
                  </button>
                </>
              ) : (
                <>
                  <Link href="/sign-in" style={ACTION_BTN_STYLE}>
                    <LogIn size={19} strokeWidth={1.9} />
                    <span>Masuk</span>
                  </Link>
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => void handleCopyLink()} aria-label="Salin link profil">
                    {copied ? <Check size={19} color="var(--primary)" /> : <Copy size={19} strokeWidth={1.9} />}
                    <span>{copied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </>
              )}
            </div>

            <div
              style={{
                background: 'var(--card)',
                borderRadius: 16,
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              }}
            >
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--foreground)' }}>{profile.phone || '-'}</div>
                <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>Ponsel</div>
              </div>

              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--foreground)', wordBreak: 'break-all' }}>@{profile.username}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>Username</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  aria-label="Salin link profil"
                  style={{
                    border: '1px solid var(--border)',
                    background: 'transparent',
                    color: copied ? 'var(--primary)' : 'var(--muted-foreground)',
                    cursor: 'pointer',
                    padding: 6,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  {copied ? <Check size={18} /> : <Copy size={18} />}
                </button>
              </div>

              <div style={{ padding: '12px 16px' }}>
                <div style={{ fontSize: 14, color: 'var(--foreground)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45 }}>
                  {profile.about || 'Halo! Saya menggunakan CuitCuit.'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>Bio</div>
              </div>
            </div>

            {msg && <div className="hc-alert">{msg}</div>}
          </div>
        </section>
      </main>

      {showGift && (
        <GiftModal
          recipientId={profile.id}
          recipientName={profile.name}
          onClose={() => setShowGift(false)}
          onSent={({ giftLabel, amount }) => {
            setMsg(`Gift ${giftLabel} sebesar ${amount.toLocaleString('id-ID')} Koin berhasil dikirim ke ${profile.name}!`)
          }}
        />
      )}
    </>
  )
}
