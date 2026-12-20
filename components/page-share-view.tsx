'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Globe2, Lock, Users, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { respondToInvitation } from '@/app/actions/invitations'
import type { FeedPost } from '@/app/actions/community'

type SharedPageData = {
  page: {
    id: string
    ownerId: string
    name: string
    slug: string
    description: string
    followerCount: number
    isFollowing: boolean
    pendingInvitationId: string | null
  }
  posts: FeedPost[]
}

function postTime(value: Date | string) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

export function PageShareView({ data, currentUserId }: { data: SharedPageData; currentUserId: string }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [isFollowing, setIsFollowing] = useState(data.page.isFollowing)
  const [followerCount, setFollowerCount] = useState(data.page.followerCount)
  const [inviteId, setInviteId] = useState(data.page.pendingInvitationId)

  async function handleRespond(decision: 'accept' | 'decline') {
    if (!inviteId) return
    setBusy(true)
    setMsg('')
    try {
      await respondToInvitation(inviteId, decision)
      if (decision === 'accept') {
        setIsFollowing(true)
        setFollowerCount((c) => c + 1)
        setInviteId(null)
        setMsg('Undangan diterima! Anda sekarang mengikuti halaman ini.')
      } else {
        setInviteId(null)
        setMsg('Undangan ditolak.')
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal memproses undangan.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <div className="hc-card hc-field-stack">
          <span className="section-kicker">TAUTAN HALAMAN KOMUNITAS</span>
          <h1><Globe2 size={22} style={{ display: 'inline', verticalAlign: '-4px', marginRight: 8 }} />{data.page.name}</h1>
          <p className="hc-muted">{data.page.description || 'Halaman komunitas di Cuit Cuit.'}</p>
          <div className="hc-muted"><Users size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />{followerCount} pengikut</div>

          {msg && <div className="hc-alert">{msg}</div>}

          {data.page.ownerId === currentUserId || isFollowing ? (
            <Link className="hc-btn-primary hc-self-start" href={`/community/${data.page.slug}`}>Buka Halaman</Link>
          ) : inviteId ? (
            <div className="hc-row-actions">
              <button type="button" className="hc-btn-primary" disabled={busy} onClick={() => void handleRespond('accept')}>
                <Check size={15} /> Terima Undangan & Ikuti
              </button>
              <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespond('decline')}>
                <X size={15} /> Tolak
              </button>
            </div>
          ) : (
            <div className="hc-alert">
              <Lock size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
              Hanya orang yang memiliki link ini yang dapat melihat halaman, dan hanya yang menerima undangan yang dapat mengikuti.
            </div>
          )}

          <Link className="hc-btn-small hc-self-start" href="/community">Kembali ke Komunitas</Link>
        </div>

        <div className="hc-card">
          <h3>Postingan Terbaru ({data.posts.length})</h3>
          {data.posts.length === 0 ? (
            <p className="hc-muted">Belum ada postingan di halaman ini.</p>
          ) : (
            <ul className="hc-list">
              {data.posts.map((post) => (
                <li key={post.id} className="hc-list-row">
                  <div>
                    <strong>{post.authorName}</strong>
                    <div className="hc-muted">{post.body}</div>
                    <div className="hc-muted">{postTime(post.createdAt)}</div>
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
