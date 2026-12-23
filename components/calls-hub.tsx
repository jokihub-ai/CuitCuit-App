'use client'

import { type FormEvent, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Check, ContactRound, MessageCircle, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing,
  Search, Smartphone, Trash2, User, UserPlus, Users, Video, X,
} from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { useActiveCall } from '@/components/active-call-provider'
import { GroupCallModal } from '@/components/group-call-modal'
import { PublicProfileModal } from '@/components/public-profile-modal'
import { getCallHistory, type CallHistoryItem } from '@/app/actions/calls'
import { startConversation } from '@/app/actions/chat'
import {
  deleteContact, getContacts, syncContacts, type ContactItem,
} from '@/app/actions/features'
import { maskEmail } from '@/lib/utils'

type MainTab = 'history' | 'contacts'
type CallFilter = 'all' | 'outgoing' | 'incoming' | 'missed'

type PickerContact = { name?: string[]; tel?: string[]; email?: string[] }
type NavigatorWithContacts = Navigator & {
  contacts?: {
    select: (props: string[], opts: { multiple: boolean }) => Promise<PickerContact[]>
  }
}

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

type ActiveMultiCall = {
  kind: 'multi'
  calleeIds: string[]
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
  initialTab = 'history',
}: {
  currentUserId: string
  initialCalls: CallHistoryItem[]
  initialContacts: ContactItem[]
  initialTab?: MainTab
}) {
  const router = useRouter()
  const [tab, setTab] = useState<MainTab>(initialTab)
  const [calls, setCalls] = useState<CallHistoryItem[]>(initialCalls)
  const [contacts, setContacts] = useState<ContactItem[]>(initialContacts)
  const [filter, setFilter] = useState<CallFilter>('all')
  const [query, setQuery] = useState('')
  const [activeCall, setActiveCall] = useState<ActivePersonalCall | ActiveGroupCall | ActiveMultiCall | null>(null)
  const { startSingleCall, startMultiCall: openGlobalMultiCall } = useActiveCall()
  const [refreshing, setRefreshing] = useState(false)
  const [multiPickerOpen, setMultiPickerOpen] = useState(false)
  const [selectedPeerIds, setSelectedPeerIds] = useState<string[]>([])
  const [profileUserId, setProfileUserId] = useState<string | null>(null)

  // Contacts form state
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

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

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return contacts
    return contacts.filter((c) =>
      c.displayName.toLowerCase().includes(q)
      || (c.phone ?? '').toLowerCase().includes(q)
      || (c.email ?? '').toLowerCase().includes(q),
    )
  }, [contacts, query])

  const matchedContacts = useMemo(
    () => contacts.filter((c) => Boolean(c.matchedUserId)),
    [contacts],
  )

  function toggleSelectPeer(userId: string) {
    setSelectedPeerIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    )
  }

  function startMultiCall(callType: 'voice' | 'video') {
    if (selectedPeerIds.length === 0) return
    setMultiPickerOpen(false)
    openGlobalMultiCall({
      currentUserId,
      callType,
      mode: 'outgoing',
      calleeIds: selectedPeerIds,
    })
    setSelectedPeerIds([])
  }

  async function refreshHistory() {
    setRefreshing(true)
    try {
      setCalls(await getCallHistory())
    } catch {
      // Keep current list on transient error
    } finally {
      setRefreshing(false)
    }
  }

  async function refreshContacts() {
    setContacts(await getContacts())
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
    startSingleCall({
      peerId: item.peerId,
      peerName: item.peerName,
      conversationId: item.conversationId ?? undefined,
      callType,
    })
  }

  async function handleStartChat(userId: string) {
    try {
      await startConversation(userId)
      router.push('/')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Gagal membuka obrolan.')
    }
  }

  async function handleDeviceSync() {
    setStatus('')
    const nav = navigator as NavigatorWithContacts
    if (!nav.contacts?.select) {
      setStatus('Browser ini belum mendukung Contact Picker otomatis (didukung di Chrome Android). Gunakan tambah manual di bawah.')
      return
    }
    setBusy(true)
    try {
      const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: true })
      const entries = picked.flatMap((c) => {
        const displayName = c.name?.[0] ?? ''
        const tels = (c.tel ?? []).filter(Boolean)
        const emails = (c.email ?? []).filter(Boolean)
        if (tels.length === 0 && emails.length === 0) {
          return displayName ? [{ name: displayName, phone: '', email: '' }] : []
        }
        if (tels.length > 0) {
          return tels.map((tel, idx) => ({
            name: displayName,
            phone: tel,
            email: idx === 0 ? (emails[0] ?? '') : '',
          }))
        }
        return emails.map((em) => ({ name: displayName, phone: '', email: em }))
      })
      const res = await syncContacts(entries)
      await refreshContacts()
      setStatus(`Berhasil menyinkronkan ${res.added} kontak (${res.matched} terhubung ke akun Cuit Cuit).`)
    } catch {
      setStatus('Sinkronisasi kontak dibatalkan atau gagal.')
    } finally {
      setBusy(false)
    }
  }

  async function handleManualAdd(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() && !phone.trim() && !email.trim()) return
    setBusy(true)
    setStatus('')
    try {
      const res = await syncContacts([{ name, phone, email }])
      setName('')
      setPhone('')
      setEmail('')
      await refreshContacts()
      setStatus(res.matched > 0 ? 'Kontak ditambahkan dan cocok dengan pengguna Cuit Cuit.' : 'Kontak tersimpan.')
    } catch {
      setStatus('Gagal menambahkan kontak.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteContact(id: string) {
    await deleteContact(id)
    await refreshContacts()
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header" style={{ justifyContent: 'flex-end' }}>
          <div className="hc-row-actions">
            <button
              type="button"
              className="hc-btn-primary"
              onClick={() => void handleDeviceSync()}
              disabled={busy}
            >
              <Smartphone size={16} /> Sinkron Kontak
            </button>
            {tab === 'history' && (
              <>
                <button
                  type="button"
                  className="hc-btn-small"
                  onClick={() => { setSelectedPeerIds([]); setMultiPickerOpen(true) }}
                >
                  <Users size={15} /> Panggil Banyak
                </button>
                <button
                  type="button"
                  className="hc-btn-small"
                  onClick={() => void refreshHistory()}
                  disabled={refreshing}
                >
                  {refreshing ? 'Memuat…' : 'Segarkan'}
                </button>
              </>
            )}
          </div>
        </header>

        {status && <div className="hc-alert">{status}</div>}

        <label className="search-box" htmlFor="calls-contacts-search">
          <Search size={17} aria-hidden="true" />
          <input
            id="calls-contacts-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'history' ? 'Cari riwayat panggilan atau grup…' : 'Cari nama, nomor, atau email kontak…'}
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

        {tab === 'history' ? (
          <>
            <div className="hc-card">
              <h3><Phone size={16} /> Riwayat Panggilan</h3>
              {filteredCalls.length === 0 ? (
                <p className="hc-muted">
                  {calls.length === 0
                    ? 'Belum ada riwayat panggilan. Pilih tab Kontak untuk mulai menelepon atau menghubungi teman.'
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
                          {!item.isGroup && item.peerId ? (
                            <button
                              type="button"
                              onClick={() => setProfileUserId(item.peerId)}
                              aria-label={`Lihat profil publik ${item.peerName}`}
                              title="Lihat profil publik"
                              style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', flexShrink: 0 }}
                            >
                              <span className="avatar avatar-small">
                                {item.peerImage ? <img src={item.peerImage} alt={item.peerName} /> : initials(item.peerName)}
                              </span>
                            </button>
                          ) : (
                            <span className={`avatar avatar-small ${item.isGroup ? 'group-avatar-chip' : ''}`}>
                              <Users size={16} />
                            </span>
                          )}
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
          </>
        ) : (
          <>
            <div className="hc-card">
              <h3><UserPlus size={16} /> Tambah Kontak Manual</h3>
              <form className="hc-form-grid" onSubmit={(e) => void handleManualAdd(e)}>
                <input placeholder="Nama kontak" value={name} onChange={(e) => setName(e.target.value)} />
                <input placeholder="Nomor ponsel (mis. +62812...)" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <input type="email" placeholder="Email (opsional)" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="hc-btn-primary" type="submit" disabled={busy}>Simpan</button>
              </form>
            </div>

            <div className="hc-card">
              <h3><ContactRound size={16} /> Daftar Kontak ({filteredContacts.length})</h3>
              {filteredContacts.length === 0 ? (
                <p className="hc-muted">
                  {contacts.length === 0
                    ? 'Belum ada kontak tersinkronisasi.'
                    : 'Tidak ada kontak yang cocok dengan pencarian ini.'}
                </p>
              ) : (
                <ul className="hc-list">
                  {filteredContacts.map((c) => {
                    const meta = [c.phone, c.email ? maskEmail(c.email) : ''].filter(Boolean).join(' · ')
                    return (
                      <li key={c.id} className="hc-list-row call-history-row">
                        <div className="call-history-main">
                          {c.matchedUserId ? (
                            <button
                              type="button"
                              onClick={() => setProfileUserId(c.matchedUserId!)}
                              aria-label={`Lihat profil publik ${c.displayName}`}
                              title="Lihat profil publik"
                              style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', flexShrink: 0 }}
                            >
                              <span className="avatar avatar-small" style={{ overflow: 'hidden' }}>
                                {c.matchedUserImage ? (
                                  <img
                                    src={c.matchedUserImage}
                                    alt={c.displayName}
                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                  />
                                ) : (
                                  initials(c.matchedUserName || c.displayName)
                                )}
                              </span>
                            </button>
                          ) : (
                            <span
                              className="avatar avatar-small"
                              style={{ background: '#e5e7eb', color: '#6b7280' }}
                              aria-hidden="true"
                            >
                              <User size={18} />
                            </span>
                          )}
                          <div className="call-history-copy">
                            <strong>{c.displayName}</strong>
                            <span className="call-history-meta">{meta || 'Tanpa nomor/email'}</span>
                          </div>
                        </div>
                        <div className="hc-row-actions call-history-actions">
                          {c.matchedUserId ? (
                            <>
                              <button
                                type="button"
                                className="icon-button call-action-btn"
                                title={`Chat dengan ${c.displayName}`}
                                aria-label={`Chat dengan ${c.displayName}`}
                                onClick={() => void handleStartChat(c.matchedUserId!)}
                              >
                                <MessageCircle size={17} />
                              </button>
                              <button
                                type="button"
                                className="icon-button call-action-btn"
                                title={`Panggilan suara ke ${c.displayName}`}
                                aria-label={`Panggilan suara ke ${c.displayName}`}
                                onClick={() =>
                                  startSingleCall({
                                    peerId: c.matchedUserId!,
                                    peerName: c.displayName,
                                    callType: 'voice',
                                  })
                                }
                              >
                                <Phone size={17} />
                              </button>
                              <button
                                type="button"
                                className="icon-button call-action-btn"
                                title={`Panggilan video ke ${c.displayName}`}
                                aria-label={`Panggilan video ke ${c.displayName}`}
                                onClick={() =>
                                  startSingleCall({
                                    peerId: c.matchedUserId!,
                                    peerName: c.displayName,
                                    callType: 'video',
                                  })
                                }
                              >
                                <Video size={17} />
                              </button>
                            </>
                          ) : c.phone ? (
                            <a
                              href={`sms:${encodeURIComponent(c.phone)}?body=${encodeURIComponent(`Halo ${c.displayName}, yuk gabung ngobrol bareng saya di Cuit Cuit!`)}`}
                              style={{ color: '#0b8473', fontWeight: 650, fontSize: 13, textDecoration: 'none', padding: '6px 8px' }}
                            >
                              Undang
                            </a>
                          ) : (
                            <span style={{ color: '#0b8473', fontWeight: 650, fontSize: 13, padding: '6px 8px' }}>Undang</span>
                          )}
                          <button
                            className="hc-icon-danger"
                            type="button"
                            onClick={() => void handleDeleteContact(c.id)}
                            aria-label="Hapus kontak"
                            title="Hapus kontak"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </section>

      {activeCall?.kind === 'group' && (
        <GroupCallModal
          groupId={activeCall.groupId}
          groupName={activeCall.groupName}
          currentUserId={currentUserId}
          callType={activeCall.callType}
          onClose={handleCloseCall}
        />
      )}

      {multiPickerOpen && (
        <div
          className="hc-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Pilih beberapa kontak untuk dipanggil sekaligus"
          onClick={() => setMultiPickerOpen(false)}
        >
          <div className="hc-multi-picker-card" onClick={(e) => e.stopPropagation()}>
            <div className="hc-multi-picker-head">
              <div>
                <h3>Panggil Banyak Orang</h3>
                <p className="hc-muted">Pilih hingga 8 kontak (misal 4 orang sekaligus) dalam 1 panggilan.</p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setMultiPickerOpen(false)}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            {matchedContacts.length === 0 ? (
              <p className="hc-muted">
                Belum ada kontak yang terhubung ke akun Cuit Cuit. Sinkronkan atau tambahkan kontak terlebih dahulu.
              </p>
            ) : (
              <ul className="hc-multi-picker-list">
                {matchedContacts.map((c) => {
                  const uid = c.matchedUserId!
                  const checked = selectedPeerIds.includes(uid)
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        className={`hc-multi-picker-item ${checked ? 'is-selected' : ''}`}
                        onClick={() => toggleSelectPeer(uid)}
                      >
                        <span className="avatar avatar-small">{initials(c.displayName)}</span>
                        <span className="hc-multi-picker-copy">
                          <strong>{c.displayName}</strong>
                          <small>{c.phone || (c.email ? maskEmail(c.email) : 'Anggota Cuit Cuit')}</small>
                        </span>
                        <span className={`hc-check-circle ${checked ? 'is-checked' : ''}`}>
                          {checked && <Check size={13} />}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            <div className="hc-multi-picker-footer">
              <span className="hc-muted">{selectedPeerIds.length} dipilih</span>
              <div className="hc-row-actions">
                <button
                  type="button"
                  className="hc-btn-small"
                  disabled={selectedPeerIds.length === 0}
                  onClick={() => startMultiCall('voice')}
                >
                  <Phone size={14} /> Suara
                </button>
                <button
                  type="button"
                  className="hc-btn-primary"
                  disabled={selectedPeerIds.length === 0}
                  onClick={() => startMultiCall('video')}
                >
                  <Video size={14} /> Video
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {profileUserId && (
        <PublicProfileModal
          userId={profileUserId}
          currentUserId={currentUserId}
          onClose={() => setProfileUserId(null)}
        />
      )}
    </main>
  )
}
