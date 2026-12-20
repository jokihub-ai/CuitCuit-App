'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Copy, Globe2, Lock, Settings, Users, X } from 'lucide-react'
import {
  getGroupPublicProfile,
  getPagePublicProfile,
  type EntityPublicProfile,
} from '@/app/actions/invitations'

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
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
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
        className="hc-card"
        style={{ width: '100%', maxWidth: 460, padding: 0, overflow: 'hidden', position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="clear-search"
          onClick={onClose}
          aria-label="Tutup"
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            background: 'rgba(255,255,255,0.9)',
            borderRadius: '50%',
            width: 30,
            height: 30,
            display: 'grid',
            placeItems: 'center',
            zIndex: 2,
          }}
        >
          <X size={16} />
        </button>

        {loading ? (
          <div style={{ padding: 24 }}><p className="hc-muted">Memuat profil…</p></div>
        ) : !profile ? (
          <div style={{ padding: 24 }}><p className="hc-muted">Profil tidak ditemukan atau bersifat privat.</p></div>
        ) : (
          <>
            <div
              style={{
                height: 130,
                background: profile.bannerUrl
                  ? `center/cover url(${profile.bannerUrl})`
                  : 'linear-gradient(120deg, #108b78, #2ec4b6)',
              }}
            />
            <div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginTop: -34 }}>
                <div
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 18,
                    border: '3px solid #fff',
                    overflow: 'hidden',
                    background: '#e6f4f1',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                    color: '#108b78',
                    flexShrink: 0,
                  }}
                >
                  {profile.avatarUrl ? (
                    <img src={profile.avatarUrl} alt={profile.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : kind === 'group' ? (
                    <Users size={26} />
                  ) : (
                    <Globe2 size={26} />
                  )}
                </div>
                <div style={{ paddingBottom: 4 }}>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{profile.name}</h2>
                  <div className="hc-muted" style={{ fontSize: 12 }}>
                    {profile.slug ? `@${profile.slug} · ` : ''}
                    {profile.category} ·{' '}
                    {profile.privacy === 'private' ? (
                      <><Lock size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> Privat</>
                    ) : (
                      <><Globe2 size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> Publik</>
                    )}
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: 14 }}>
                {profile.description || (kind === 'group' ? 'Grup obrolan bersama di Cuit Cuit.' : 'Halaman komunitas di Cuit Cuit.')}
              </p>

              <div className="hc-muted" style={{ fontSize: 13 }}>
                <Users size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                {profile.memberOrFollowerCount} {kind === 'group' ? 'anggota' : 'pengikut'} · Dibuat{' '}
                {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(profile.createdAt))}
              </div>

              {shareUrl && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <small className="hc-muted">Link {kind === 'group' ? 'Grup' : 'Halaman'} (hanya pemilik link yang bisa melihat):</small>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      readOnly
                      value={shareUrl}
                      style={{ flex: 1, fontSize: 12, padding: '7px 10px', borderRadius: 8, border: '1px solid #d1d5db' }}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button type="button" className="hc-btn-small" onClick={() => void handleCopy()}>
                      {copied ? <><Check size={14} /> Disalin</> : <><Copy size={14} /> Salin</>}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {profile.slug && (
                  <Link href={`/community/${profile.slug}`} className="hc-btn-primary" onClick={onClose}>
                    Buka Halaman
                  </Link>
                )}
                {profile.ownerId === currentUserId && (
                  <Link
                    href={kind === 'group' ? '/groups/manage' : '/community/manage'}
                    className="hc-btn-small"
                    onClick={onClose}
                  >
                    <Settings size={14} /> Pengaturan {kind === 'group' ? 'Grup' : 'Halaman'}
                  </Link>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
