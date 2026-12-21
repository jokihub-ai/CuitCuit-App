'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Copy, Gift, Globe2, MessageCircle, X } from 'lucide-react'
import { getPublicProfile, type PublicProfileData } from '@/app/actions/features'
import { startConversation } from '@/app/actions/chat'
import { GiftModal } from '@/components/gift-modal'

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'C'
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
  border: 'none',
  background: '#ffffff',
  color: '#17312e',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
  textDecoration: 'none',
}

export function PublicProfileModal({
  userId,
  currentUserId,
  onClose,
}: {
  userId: string
  currentUserId: string
  onClose: () => void
}) {
  const router = useRouter()
  const [profile, setProfile] = useState<PublicProfileData | null>(null)
  const [loading, setLoading] = useState(true)
  const [showGift, setShowGift] = useState(false)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    getPublicProfile(userId)
      .then((res) => {
        if (active) setProfile(res)
      })
      .catch(() => {
        if (active) setProfile(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  async function handleStartChat() {
    if (!profile) return
    try {
      await startConversation(profile.id)
      onClose()
      router.push('/')
    } catch {
      setMsg('Gagal membuka obrolan.')
    }
  }

  async function handleCopyLink() {
    if (!profile?.username) return
    const url = `${window.location.origin}/${profile.username}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setMsg('Gagal menyalin tautan profil.')
    }
  }

  const isSelf = profile?.id === currentUserId

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Profil publik"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 70,
          padding: 16,
        }}
        onClick={onClose}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 400,
            maxHeight: '90dvh',
            overflowY: 'auto',
            borderRadius: 24,
            background: '#f2f2f7',
            padding: '22px 16px 20px',
            position: 'relative',
            boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup profil"
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: 'none',
              background: '#ffffff',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              color: '#475569',
              boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
            }}
          >
            <X size={16} />
          </button>

          {loading ? (
            <p className="hc-muted" style={{ textAlign: 'center', padding: 24 }}>Memuat profil…</p>
          ) : !profile ? (
            <p className="hc-muted" style={{ textAlign: 'center', padding: 24 }}>Profil tidak ditemukan.</p>
          ) : (
            <>
              {/* Centered Avatar + Name */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 8, paddingTop: 4 }}>
                <div
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: '50%',
                    overflow: 'hidden',
                    background: 'linear-gradient(135deg, #108b78, #2ec4b6)',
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
                    initials(profile.name)
                  )}
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700, color: '#111827' }}>{profile.name}</h2>
                  <div style={{ fontSize: 13, color: '#6b7280', marginTop: 2 }}>
                    Bergabung {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(profile.joinedAt))}
                  </div>
                </div>
              </div>

              {/* Quick Action Pill Buttons */}
              <div style={{ display: 'flex', gap: 8 }}>
                {!isSelf && (
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => void handleStartChat()}>
                    <MessageCircle size={19} strokeWidth={1.9} />
                    <span>Obrolan</span>
                  </button>
                )}
                {!isSelf && (
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => setShowGift(true)}>
                    <Gift size={19} strokeWidth={1.9} color="#108b78" />
                    <span>Gift</span>
                  </button>
                )}
                {profile.username && (
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => void handleCopyLink()} aria-label="Salin link profil">
                    {copied ? <Check size={19} color="#108b78" /> : <Copy size={19} strokeWidth={1.9} />}
                    <span>{copied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                )}
              </div>

              {/* Grouped Info Card (No Email) */}
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 16,
                  overflow: 'hidden',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                }}
              >
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ fontSize: 15, fontWeight: 500, color: '#111827' }}>{profile.phone || '-'}</div>
                  <div style={{ fontSize: 12, color: '#8e8e93', marginTop: 2 }}>Ponsel</div>
                </div>

                <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 500, color: '#111827', wordBreak: 'break-all' }}>
                      {profile.username ? `@${profile.username}` : '-'}
                    </div>
                    <div style={{ fontSize: 12, color: '#8e8e93', marginTop: 2 }}>Username</div>
                  </div>
                  {profile.username && (
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      aria-label="Salin link profil"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: copied ? '#108b78' : '#64748b',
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
                  )}
                </div>

                <div style={{ padding: '12px 16px' }}>
                  <div style={{ fontSize: 14, color: '#111827', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45 }}>
                    {profile.about}
                  </div>
                  <div style={{ fontSize: 12, color: '#8e8e93', marginTop: 2 }}>Bio</div>
                </div>
              </div>

              {profile.pages.length > 0 && (
                <div style={{ background: '#ffffff', borderRadius: 16, padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12, color: '#8e8e93' }}>Halaman Komunitas ({profile.pages.length})</div>
                  {profile.pages.map((pg) => (
                    <Link
                      key={pg.id}
                      href={`/community/${pg.slug}`}
                      onClick={onClose}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#108b78', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}
                    >
                      <Globe2 size={14} /> {pg.name}
                    </Link>
                  ))}
                </div>
              )}

              {msg && <div className="hc-alert">{msg}</div>}
            </>
          )}
        </div>
      </div>

      {showGift && profile && (
        <GiftModal
          recipientId={profile.id}
          recipientName={profile.name}
          onClose={() => setShowGift(false)}
          onSent={({ giftLabel, amount }) => {
            setMsg(`Gift ${giftLabel} sebesar Rp${amount.toLocaleString('id-ID')} berhasil dikirim ke ${profile.name}!`)
          }}
        />
      )}
    </>
  )
}
