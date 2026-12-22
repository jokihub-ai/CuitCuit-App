'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Lock, Users, X } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { respondToInvitation } from '@/app/actions/invitations'

type SharedGroup = {
  id: string
  name: string
  description: string
  category: string
  privacy: string
  memberCount: number
  isMember: boolean
  pendingInvitationId: string | null
}

export function GroupShareView({ group }: { group: SharedGroup }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [isMember, setIsMember] = useState(group.isMember)
  const [inviteId, setInviteId] = useState(group.pendingInvitationId)

  async function handleRespond(decision: 'accept' | 'decline') {
    if (!inviteId) return
    setBusy(true)
    setMsg('')
    try {
      await respondToInvitation(inviteId, decision)
      if (decision === 'accept') {
        setIsMember(true)
        setInviteId(null)
        setMsg('Undangan diterima! Anda sekarang anggota grup ini.')
        router.push('/groups')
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
        <div className="hc-card hc-field-stack" style={{ maxWidth: 560, margin: '24px auto', textAlign: 'center', alignItems: 'center' }}>
          <img
            src="/icon-192x192.png"
            alt="Cuit Cuit"
            style={{ width: 64, height: 64, borderRadius: 18, objectFit: 'cover', border: '1px solid var(--border)' }}
          />
          <span className="section-kicker">TAUTAN GRUP · {group.category.toUpperCase()}</span>
          <h1 style={{ margin: 0 }}><Users size={22} style={{ display: 'inline', verticalAlign: '-4px', marginRight: 8 }} />{group.name}</h1>
          <p className="hc-muted">{group.description || 'Grup obrolan bersama di Cuit Cuit.'}</p>
          <div className="hc-muted">{group.memberCount} anggota · Privasi: {group.privacy === 'private' ? 'Privat' : 'Publik'}</div>

          {msg && <div className="hc-alert">{msg}</div>}

          {isMember ? (
            <Link className="hc-btn-primary hc-self-start" href="/groups">Buka di Daftar Grup</Link>
          ) : inviteId ? (
            <div className="hc-row-actions">
              <button type="button" className="hc-btn-primary" disabled={busy} onClick={() => void handleRespond('accept')}>
                <Check size={15} /> Terima Undangan & Bergabung
              </button>
              <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespond('decline')}>
                <X size={15} /> Tolak
              </button>
            </div>
          ) : (
            <div className="hc-alert">
              <Lock size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
              Hanya orang yang memiliki link ini yang dapat melihat informasi grup, dan hanya yang menerima undangan yang dapat bergabung.
            </div>
          )}

          <Link className="hc-btn-small hc-self-start" href="/groups">Kembali ke Grup</Link>
        </div>
      </section>
    </main>
  )
}
