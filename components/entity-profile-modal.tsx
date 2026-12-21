'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Copy, ExternalLink, Gift, Globe2, Lock, Settings, Users, X } from 'lucide-react'
import {
  getGroupPublicProfile,
  getPagePublicProfile,
  type EntityPublicProfile,
} from '@/app/actions/invitations'
import { GiftModal } from '@/components/gift-modal'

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

export function EntityProfileModal({
  kind,
  entityId,
  currentUserId,
  onClose,
}: {
  kind: 'group' | 'page'
  entityId: string
  currentUserId: string
  onClose: () => void
}) {
  const [profile, setProfile] = useState<EntityPublicProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [showGift, setShowGift] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    const loader = kind === 'group' ? getGroupPublicProfile(entityId) : getPagePublicProfile(entityId)
    loader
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
  }, [kind, entityId])

  const shareUrl =
    profile?.sharePath && typeof window !== 'undefined'
      ? `${window.location.origin}${profile.sharePath}`
      : profile?.sharePath ?? ''

  async function handleCopy() {
    if (!shareUrl) return
    await navigator.clipboard?.writeText(shareUrl).catch(() => undefined)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const isOwner = profile?.ownerId === currentUserId
  const openHref =
    kind === 'page' && profile?.slug
      ? `/community/${profile.slug}`
      : kind === 'group' && profile?.slug
        ? `/group/${profile.slug}`
        : profile?.sharePath || ''

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={kind === 'group' ? 'Profil publik grup' : 'Profil publik halaman'}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 75,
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
            background: 'var(--background)',
            overflow: 'hidden',
            position: 'relative',
            boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: '1px solid var(--border)',
              background: 'var(--card)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              color: 'var(--muted-foreground)',
              boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
              zIndex: 2,
            }}
          >
            <X size={16} />
          </button>

          {loading ? (
            <p className="hc-muted" style={{ textAlign: 'center', padding: 28 }}>Memuat profil…</p>
          ) : !profile ? (
            <p className="hc-muted" style={{ textAlign: 'center', padding: 28 }}>Profil tidak ditemukan atau bersifat privat.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 20 }}>
              {/* Optional subtle banner */}
              {profile.bannerUrl ? (
                <div
                  style={{
                    height: 110,
                    background: `center/cover url(${profile.bannerUrl})`,
                  }}
                />
              ) : (
                <div style={{ height: 14 }} />
              )}

              {/* Centered Avatar + Name */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 8,
                  padding: '0 16px',
                  marginTop: profile.bannerUrl ? -48 : 0,
                }}
              >
                <div
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: '50%',
                    border: profile.bannerUrl ? '3px solid var(--background)' : 'none',
                    overflow: 'hidden',
                    background: 'linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 72%, #34d399))',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#ffffff',
                    boxShadow: '0 6px 18px rgba(16, 139, 120, 0.25)',
                  }}
                >
                  {profile.avatarUrl ? (
                    <img src={profile.avatarUrl} alt={profile.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : kind === 'group' ? (
                    <Users size={32} />
                  ) : (
                    <Globe2 size={32} />
                  )}
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700, color: 'var(--foreground)' }}>{profile.name}</h2>
                  <div style={{ fontSize: 13, color: 'var(--muted-foreground)', marginTop: 2 }}>
                    {profile.memberOrFollowerCount} {kind === 'group' ? 'anggota' : 'pengikut'} ·{' '}
                    {profile.privacy === 'private' ? (
                      <><Lock size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> Privat</>
                    ) : (
                      <><Globe2 size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> Publik</>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Action Pill Buttons */}
              <div style={{ display: 'flex', gap: 8, padding: '0 16px' }}>
                {openHref && (
                  <Link href={openHref} style={ACTION_BTN_STYLE} onClick={onClose}>
                    <ExternalLink size={19} strokeWidth={1.9} />
                    <span>Buka</span>
                  </Link>
                )}
                {!isOwner && (
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => setShowGift(true)}>
                    <Gift size={19} strokeWidth={1.9} color="var(--primary)" />
                    <span>Gift</span>
                  </button>
                )}
                {shareUrl && (
                  <button type="button" style={ACTION_BTN_STYLE} onClick={() => void handleCopy()} aria-label="Salin tautan">
                    {copied ? <Check size={19} color="var(--primary)" /> : <Copy size={19} strokeWidth={1.9} />}
                    <span>{copied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                )}
                {isOwner && (
                  <Link
                    href={kind === 'group' ? '/groups/manage' : '/community/manage'}
                    style={ACTION_BTN_STYLE}
                    onClick={onClose}
                  >
                    <Settings size={19} strokeWidth={1.9} />
                    <span>Atur</span>
                  </Link>
                )}
              </div>

              {/* Grouped Info Card */}
              <div style={{ padding: '0 16px' }}>
                <div
                  style={{
                    background: 'var(--card)',
                    borderRadius: 16,
                    overflow: 'hidden',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  }}
                >
                  <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--foreground)', wordBreak: 'break-all' }}>
                        {profile.slug ? `@${profile.slug}` : '-'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>Username</div>
                    </div>
                    {shareUrl && (
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        aria-label="Salin tautan"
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
                    )}
                  </div>

                  {profile.category && (
                    <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--foreground)' }}>{profile.category}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>Kategori</div>
                    </div>
                  )}

                  <div style={{ padding: '12px 16px' }}>
                    <div style={{ fontSize: 14, color: 'var(--foreground)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45 }}>
                      {(profile.description || (kind === 'group' ? 'Grup obrolan bersama di CuitCuit.' : 'Halaman komunitas di CuitCuit.')).replace(/halochat/gi, 'CuitCuit')}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>Bio / Deskripsi</div>
                  </div>
                </div>
              </div>

              {msg && (
                <div style={{ padding: '0 16px' }}>
                  <div className="hc-alert">{msg}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showGift && profile && (
        <GiftModal
          recipientId={profile.ownerId}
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
