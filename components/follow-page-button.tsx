'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { UserPlus } from 'lucide-react'
import { followCommunityPage } from '@/app/actions/community'

export function FollowPageButton({ pageId, isPrivate = false }: { pageId: string; isPrivate?: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleFollow() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await followCommunityPage(pageId, true)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengikuti halaman.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        className="hc-btn-primary"
        disabled={busy}
        onClick={() => void handleFollow()}
      >
        <UserPlus size={15} /> {busy ? 'Memproses…' : isPrivate ? 'Minta Gabung' : 'Follow'}
      </button>
      {error && <span style={{ fontSize: 12, color: '#dc2626' }}>{error}</span>}
    </div>
  )
}
