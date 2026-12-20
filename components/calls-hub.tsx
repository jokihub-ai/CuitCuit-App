'use client'

import { useMemo, useState } from 'react'
import {
  Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Users, Video, X,
} from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { CallModal } from '@/components/call-modal'
import { GroupCallModal } from '@/components/group-call-modal'
import { getCallHistory, type CallHistoryItem } from '@/app/actions/calls'
import type { ContactItem } from '@/app/actions/features'

type CallFilter = 'all' | 'outgoing' | 'incoming' | 'missed'

type ActivePersonalCall = {
  kind: 'personal'
  peerId: string
  peerName: string
  conversationId?: string
  callType: 'voice' | 'video'
}

type ActiveGroupCall = {
  kind: 'group'
  groupId: string
  groupName: string
  callType: 'voice' | 'video'
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'C'
}

function formatDuration(sec: number) {
  if (!sec || sec <= 0) return '00:00'
  const m = Math.floor(sec / 60).toString().padStart(2, '0')
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

function formatCallTime(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) {
    return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function CallsHub({
  currentUserId,
  initialCalls,
  initialContacts,
}: {
  currentUserId: string
  initialCalls: CallHistoryItem[]
  initialContacts: ContactItem[]
}) {
  const [calls, setCalls] = useState<CallHistoryItem[]>(initialCalls)
  const [filter, setFilter] = useState<CallFilter>('all')
  const [query, setQuery] = useState('')
  const [activeCall, setActiveCall] = useState<ActivePersonalCall | ActiveGroupCall | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const matchedContacts = useMemo(
    () => initialContacts.filter((c) => Boolean(c.matchedUserId)),
    [initialContacts],
  )

  const filteredCalls = useMemo(() => {
    const q = query.trim().toLowerCase()
    return calls.filter((item) => {
      if (filter === 'outgoing' && item.direction !== 'outgoing') return false
      if (filter === 'incoming' && (item.direction !== 'incoming' || item.status === 'missed')) return false
      if (filter === 'missed' && item.status !== 'missed') return false
      if (q && !item.peerName.toLowerCase().includes(q)) return false
      return true
    })
  }, [calls, filter, query])

  async function refreshHistory() {
    setRefreshing(true)
    try {
      const latest = await getCallHistory()
      setCalls(latest)
    } catch {
      // Keep current list on transient error
    } finally {
      setRefreshing(false)
    }
  }

  function handleCloseCall() {
    setActiveCall(null)
    void refreshHistory()
  }

  function startCallback(item: CallHistoryItem, callType: 'voice' | 'video') {
    if (item.isGroup && item.groupId) {
      setActiveCall({
        kind: 'group',
        groupId: item.groupId,
        groupName: item.peerName,
        callType,
      })
      return
    }
    setActiveCall({
      kind: 'personal',
      peerId: item.peerId,
      peerName: item.peerName,
      conversationId: item.conversationId ?? undefined,
      callType,
    })
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Panggilan</h1>
            <p>Riwayat panggilan suara, video, dan grup serta panggilan cepat ke kontakmu.</p>
          </div>
          <button
            type="button"
            className="hc-btn-small"
            onClick={() => void refreshHistory()}
            disabled={refreshing}
          >
            {refreshing ? 'Memuat…' : 'Segarkan'}
          </button>
        </header>

        <div className="hc-tabs" role="tablist" aria-label="Filter riwayat panggilan">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={filter === 'all' ? 'is-active' : ''}
            onClick={() => setFilter('all')}
          >
            <Phone size={14} /> Semua ({calls.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'outgoing'}
            className={filter === 'outgoing' ? 'is-active' : ''}
            onClick={() => setFilter('outgoing')}
          >
            <PhoneOutgoing size={14} /> Keluar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'incoming'}
            className={filter === 'incoming' ? 'is-active' : ''}
            onClick={() => setFilter('incoming')}
          >
            <PhoneIncoming size={14} /> Masuk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'missed'}
            className={filter === 'missed' ? 'is-active' : ''}
            onClick={() => setFilter('missed')}
          >
            <PhoneMissed size={14} /> Tak terjawab
          </button>
        </div>

        <label className="search-box" htmlFor="calls-search">
          <Search size={17} aria-hidden="true" />
          <input
            id="calls-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama kontak atau grup…"
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="clear-search"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian"
            >
              <X size={15} />
            </button>
          )}
        </label>

        <div className="hc-card">
          <h3><Phone size={16} /> Riwayat Panggilan</h3>
          {filteredCalls.length === 0 ? (
            <p className="hc-muted">
              {calls.length === 0
                ? 'Belum ada riwayat panggilan. Mulai panggilan suara atau video dari obrolan, grup, atau daftar kontak di bawah.'
                : 'Tidak ada panggilan yang cocok dengan filter atau pencarian ini.'}
            </p>
          ) : (
            <ul className="hc-list">
              {filteredCalls.map((item) => {
                const isMissed = item.status === 'missed'
                const DirectionIcon = isMissed
                  ? PhoneMissed
                  : item.direction === 'outgoing'
                    ? PhoneOutgoing
                    : PhoneIncoming

                return (
                  <li key={item.id} className="hc-list-row call-history-row">
                    <div className="call-history-main">
                      <span className={`avatar avatar-small ${item.isGroup ? 'group-avatar-chip' : ''}`}>
                        {item.isGroup ? (
                          <Users size={16} />
                        ) : item.peerImage ? (
                          <img src={item.peerImage} alt={item.peerName} />
                        ) : (
                          initials(item.peerName)
                        )}
                      </span>
                      <div className="call-history-copy">
                        <strong className={isMissed ? 'call-missed-name' : ''}>{item.peerName}</strong>
                        <span className="call-history-meta">
                          <DirectionIcon
                            size={12}
                            className={isMissed ? 'call-icon-missed' : 'call-icon-dir'}
                            aria-hidden="true"
                          />
                          <span>
                            {item.callType === 'video' ? 'Video' : 'Suara'}
                            {item.isGroup ? ' grup' : ''}
                            {' · '}
                            {isMissed
                              ? 'Tak terjawab'
                              : item.status === 'ended'
                                ? formatDuration(item.durationSeconds)
                                : 'Berlangsung'}
                          </span>
                          <span>· {formatCallTime(item.createdAt)}</span>
                        </span>
                      </div>
                    </div>
                    <div className="hc-row-actions call-history-actions">
                      <button
                        type="button"
                        className="icon-button call-action-btn"
                        title={`Panggilan suara ke ${item.peerName}`}
                        aria-label={`Panggilan suara ke ${item.peerName}`}
                        onClick={() => startCallback(item, 'voice')}
                      >
                        <Phone size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon-button call-action-btn"
                        title={`Panggilan video ke ${item.peerName}`}
                        aria-label={`Panggilan video ke ${item.peerName}`}
                        onClick={() => startCallback(item, 'video')}
                      >
                        <Video size={17} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="hc-card">
          <h3><PhoneOutgoing size={16} /> Panggil Cepat dari Kontak ({matchedContacts.length})</h3>
          {matchedContacts.length === 0 ? (
            <p className="hc-muted">
              Belum ada kontak yang terhubung ke akun Cuit Cuit. Sinkronkan atau tambahkan teman di menu Kontak.
            </p>
          ) : (
            <ul className="hc-list">
              {matchedContacts.map((contact) => (
                <li key={contact.id} className="hc-list-row call-history-row">
                  <div className="call-history-main">
                    <span className="avatar avatar-small">{initials(contact.displayName)}</span>
                    <div className="call-history-copy">
                      <strong>{contact.displayName}</strong>
                      <span className="call-history-meta">
                        {contact.phone || contact.email || 'Anggota Cuit Cuit'}
                      </span>
                    </div>
                  </div>
                  <div className="hc-row-actions call-history-actions">
                    <button
                      type="button"
                      className="icon-button call-action-btn"
                      title={`Panggilan suara ke ${contact.displayName}`}
                      aria-label={`Panggilan suara ke ${contact.displayName}`}
                      onClick={() =>
                        setActiveCall({
                          kind: 'personal',
                          peerId: contact.matchedUserId!,
                          peerName: contact.displayName,
                          callType: 'voice',
                        })
                      }
                    >
                      <Phone size={17} />
                    </button>
                    <button
                      type="button"
                      className="icon-button call-action-btn"
                      title={`Panggilan video ke ${contact.displayName}`}
                      aria-label={`Panggilan video ke ${contact.displayName}`}
                      onClick={() =>
                        setActiveCall({
                          kind: 'personal',
                          peerId: contact.matchedUserId!,
                          peerName: contact.displayName,
                          callType: 'video',
                        })
                      }
                    >
                      <Video size={17} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {activeCall?.kind === 'personal' && (
        <CallModal
          peerId={activeCall.peerId}
          peerName={activeCall.peerName}
          conversationId={activeCall.conversationId}
          callType={activeCall.callType}
          onClose={handleCloseCall}
        />
      )}

      {activeCall?.kind === 'group' && (
        <GroupCallModal
          groupId={activeCall.groupId}
          groupName={activeCall.groupName}
          currentUserId={currentUserId}
          callType={activeCall.callType}
          onClose={handleCloseCall}
        />
      )}
    </main>
  )
}
