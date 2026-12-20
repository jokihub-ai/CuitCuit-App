'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Gift, Globe2, MessageCircle, X } from 'lucide-react'
import { getPublicProfile, type PublicProfileData } from '@/app/actions/features'
import { startConversation } from '@/app/actions/chat'
import { GiftModal } from '@/components/gift-modal'

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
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
          className="hc-card hc-field-stack"
          style={{ width: '100%', maxWidth: 420, position: 'relative' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="section-kicker">PROFIL PUBLIK</span>
            <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup profil">
              <X size={16} />
            </button>
          </div>

          {loading ? (
            <p className="hc-muted">Memuat profil…</p>
          ) : !profile ? (
            <p className="hc-muted">Profil tidak ditemukan.</p>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {profile.image ? (
                  <img
                    src={profile.image}
                    alt={profile.name}
                    style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <span className="avatar" style={{ width: 56, height: 56, fontSize: 20 }}>
                    {initials(profile.name)}
                  </span>
                )}
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{profile.name}</h2>
                  <small className="hc-muted">
                    Bergabung {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(profile.joinedAt))}
                  </small>
                </div>
              </div>

              <p style={{ margin: 0 }}>{profile.about}</p>

              <div className="hc-muted" style={{ fontSize: 13 }}>
                {profile.postCount} postingan · {profile.pages.length} halaman komunitas
              </div>

              {profile.pages.length > 0 && (
                <div>
                  <p className="list-caption" style={{ marginBottom: 6 }}>HALAMAN</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {profile.pages.map((pg) => (
                      <Link
                        key={pg.id}
                        href={`/community/${pg.slug}`}
                        className="hc-btn-small"
                        onClick={onClose}
                        style={{ justifyContent: 'flex-start' }}
                      >
                        <Globe2 size={14} /> {pg.name}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {msg && <div className="hc-alert">{msg}</div>}

              {profile.id !== currentUserId && (
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button type="button" className="hc-btn-primary" onClick={() => void handleStartChat()}>
                    <MessageCircle size={15} /> Chat Pribadi
                  </button>
                  <button type="button" className="hc-btn-small" onClick={() => setShowGift(true)}>
                    <Gift size={15} /> Kirim Gift
                  </button>
                </div>
              )}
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
