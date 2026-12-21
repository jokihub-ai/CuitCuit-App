'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR from 'swr'
import {
  ArrowLeft, Check, CheckCheck, Gift, Globe2, MessageCircle, Paperclip, Plus,
  Phone, Pin, Reply, Trash2, Search, Send, Settings, Share2, UserPlus, Users, Video, Volume2, VolumeX, X,
} from 'lucide-react'
import {
  createGroup,
  getGroupMessages,
  getGroups,
  searchGroupsByName,
  sendGroupMessage,
  type GroupMessage,
  type GroupSearchResult,
  type GroupSummary,
} from '@/app/actions/groups'
import {
  getMyInvitations,
  getOrCreateGroupShareToken,
  inviteUserToGroup,
  respondToInvitation,
  type InvitationItem,
} from '@/app/actions/invitations'
import { searchPeople } from '@/app/actions/chat'
import { authClient } from '@/lib/auth-client'
import { AppRail } from '@/components/app-rail'
import { AdBanner } from '@/components/ad-banner'
import { getMutedIds, toggleMuteThread } from '@/app/actions/features'
import { uploadAttachment } from '@/lib/upload-client'
import { clearGroupMessages } from '@/app/actions/groups'
import { getPinnedState, setPinnedItem, type PinnedState } from '@/app/actions/pins'
import { playBubbleSendSound } from '@/lib/sound-alerts'
import { ATTACHMENT_ACCEPT, formatFileSize, getAttachmentCategory, getAttachmentLabel } from '@/lib/attachment-utils'
import { PublicProfileModal } from '@/components/public-profile-modal'
import { GroupCallModal } from '@/components/group-call-modal'
import { getActivePromotions, type PromotedEntityItem } from '@/app/actions/promotions'
import { GroupGiftModal } from '@/components/group-gift-modal'
import { EmojiPickerButton } from '@/components/emoji-picker'
import { EntityProfileModal } from '@/components/entity-profile-modal'
import { VoiceRecordButton } from '@/components/voice-record-button'

type Person = { id: string; name: string; image: string | null }
type Props = { user: { id: string; name: string; email: string; image?: string | null }; initialGroups: GroupSummary[] }

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
}

function timeLabel(value: Date | string) {
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

export function GroupsHub({ user, initialGroups }: Props) {
  const [activeGroupId, setActiveGroupId] = useState(initialGroups[0]?.id ?? '')
  const [showCreate, setShowCreate] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [inviteTarget, setInviteTarget] = useState('')
  const [groupName, setGroupName] = useState('')
  const [description, setDescription] = useState('')
  const [groupPrivacy, setGroupPrivacy] = useState<'public' | 'private'>('public')
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [groupQuery, setGroupQuery] = useState('')
  const [groupResults, setGroupResults] = useState<GroupSearchResult[]>([])
  const [searchingGroups, setSearchingGroups] = useState(false)
  const [draft, setDraft] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [profileUserId, setProfileUserId] = useState<string | null>(null)
  const [activeCall, setActiveCall] = useState<'voice' | 'video' | null>(null)
  const [showGiftModal, setShowGiftModal] = useState(false)
  const [groupProfileId, setGroupProfileId] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null)
  const { data: pinnedState = { itemId: null, canPin: false }, mutate: mutatePin } = useSWR<PinnedState>(
    activeGroupId ? ['group-pin', activeGroupId] : null,
    ([, gid]) => getPinnedState('group', gid as string),
    { refreshInterval: 8000 },
  )
  const longPressTimerRef = useRef<number | null>(null)

  const { data: mutedGroupIds = [], mutate: mutateMutedGroups } = useSWR<string[]>('muted-groups', () => getMutedIds('group'))
  const { data: promotedGroups = [] } = useSWR<PromotedEntityItem[]>('promoted-groups', () => getActivePromotions('group'), { refreshInterval: 30000 })
  const { data: invitations = [], mutate: mutateInvitations } = useSWR<InvitationItem[]>(
    'my-group-invitations',
    () => getMyInvitations('group'),
    { refreshInterval: 10000 },
  )
  const activeGroupMuted = Boolean(activeGroupId && mutedGroupIds.includes(activeGroupId))
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const searchSequence = useRef(0)
  const groupSearchSequence = useRef(0)

  const { data: groups = initialGroups, mutate: mutateGroups } = useSWR<GroupSummary[]>('halo-groups', getGroups, {
    fallbackData: initialGroups,
    refreshInterval: 7000,
  })
  const activeGroup = groups.find((group) => group.id === activeGroupId) ?? null
  const { data: messages = [], mutate: mutateMessages } = useSWR<GroupMessage[]>(
    activeGroupId ? ['halo-group-messages', activeGroupId] : null,
    ([, id]) => getGroupMessages(id as string),
    { refreshInterval: 3000, revalidateOnFocus: true },
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, activeGroupId])

  async function findPeople(value: string) {
    setQuery(value)
    const sequence = ++searchSequence.current
    if (value.trim().length < 2) {
      setPeople([])
      return
    }
    try {
      const result = await searchPeople(value)
      if (sequence === searchSequence.current) setPeople(result)
    } catch {
      if (sequence === searchSequence.current) setPeople([])
    }
  }

  async function findGroups(value: string) {
    setGroupQuery(value)
    const sequence = ++groupSearchSequence.current
    if (value.trim().length < 2) {
      setGroupResults([])
      setSearchingGroups(false)
      return
    }
    setSearchingGroups(true)
    try {
      const result = await searchGroupsByName(value)
      if (sequence === groupSearchSequence.current) setGroupResults(result)
    } catch {
      if (sequence === groupSearchSequence.current) setGroupResults([])
    } finally {
      if (sequence === groupSearchSequence.current) setSearchingGroups(false)
    }
  }

  async function submitGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      const id = await createGroup(groupName, description, selectedIds, groupPrivacy)
      await mutateGroups()
      setActiveGroupId(id)
      setShowCreate(false)
      setGroupName('')
      setDescription('')
      setSelectedIds([])
      setQuery('')
      setPeople([])
      setNotice('Grup dibuat! Undangan telah dikirim dan anggota akan bergabung setelah menerima undangan.')
    } catch {
      setNotice('Grup belum dapat dibuat. Periksa nama dan pilih minimal satu orang untuk diundang.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSendInvite(event: FormEvent) {
    event.preventDefault()
    if (!activeGroup || !inviteTarget.trim()) return
    setBusy(true)
    setNotice('')
    try {
      const res = await inviteUserToGroup(activeGroup.id, inviteTarget)
      setInviteTarget('')
      setShowInvite(false)
      setNotice(`Undangan dikirim ke ${res.inviteeName}. Mereka baru bisa bergabung setelah menerima undangan.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengirim undangan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleRespondInvite(invitationId: string, decision: 'accept' | 'decline') {
    setBusy(true)
    setNotice('')
    try {
      await respondToInvitation(invitationId, decision)
      await Promise.all([mutateInvitations(), mutateGroups()])
      if (groupQuery.trim().length >= 2) await findGroups(groupQuery)
      setNotice(decision === 'accept' ? 'Undangan diterima! Anda sekarang anggota grup.' : 'Undangan ditolak.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal memproses undangan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleShareGroup() {
    if (!activeGroup) return
    try {
      const res = await getOrCreateGroupShareToken(activeGroup.id)
      const fullUrl = `${window.location.origin}${res.path}`
      await navigator.clipboard?.writeText(fullUrl).catch(() => undefined)
      setNotice(`Link grup disalin (hanya yang memiliki link yang bisa melihat): ${fullUrl}`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membuat link grup.')
    }
  }

  async function submitMessage(event?: FormEvent) {
    event?.preventDefault()
    const text = draft.trim()
    const file = pendingFile
    const replyTarget = replyTo
    if ((!text && !file) || !activeGroup || busy) return
    setBusy(true)
    setDraft('')
    setPendingFile(null)
    setReplyTo(null)
    try {
      const uploaded = file ? await uploadAttachment(file) : null
      await sendGroupMessage(activeGroup.id, text, uploaded?.id, replyTarget?.id)
      if (fileRef.current) fileRef.current.value = ''
      await mutateMessages()
      await mutateGroups()
      setNotice('')
    } catch {
      setDraft(text)
      setPendingFile(file)
      setReplyTo(replyTarget)
      setNotice('Pesan grup belum terkirim. Periksa lampiran dan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  function startLongPress(message: GroupMessage) {
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = window.setTimeout(() => {
      setReplyTo(message)
      try {
        navigator.vibrate?.(20)
      } catch {
        // Ignore if vibrate is unsupported
      }
      longPressTimerRef.current = null
    }, 450)
  }

  function cancelLongPress() {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      void submitMessage()
    }
  }

  async function signOut() {
    await authClient.signOut()
    window.location.assign('/sign-in')
  }

  const showingGroupSearch = groupQuery.trim().length >= 2

  return (
    <main className={`chat-app groups-app ${activeGroupId ? 'has-active-chat' : ''}`}>
      <AppRail />

      <section className="inbox-panel" aria-label="Grup percakapan">
        <header className="inbox-header">
          <div className="inbox-heading"><div><span className="section-kicker">RUANG BERSAMA</span><h1>Grup<span className="heading-period">.</span></h1></div><div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Link className="new-chat-button" href="/groups/manage" aria-label="Pengaturan grup" title="Pengaturan grup (logo, banner, dll)"><Settings size={17} /></Link><button className="new-chat-button" aria-label="Buat grup baru" onClick={() => { setShowCreate((value) => !value); setNotice('') }}><Plus size={19} /></button></div></div>
          <label className="search-box" htmlFor="group-name-search">
            <Search size={16} aria-hidden="true" />
            <input id="group-name-search" type="search" value={groupQuery} onChange={(e) => void findGroups(e.target.value)} placeholder="Cari nama grup" autoComplete="off" />
            {groupQuery && <button type="button" className="clear-search" onClick={() => void findGroups('')} aria-label="Hapus pencarian grup"><X size={15} /></button>}
          </label>
          <p className="groups-count">{groups.length} grup · undangan masuk: {invitations.length}</p>
        </header>

        <div className="conversation-list">
          {!showCreate && promotedGroups.length > 0 && !showingGroupSearch && (
            <div className="hc-sponsor-section" style={{ padding: '0 10px 8px' }}>
              <p className="list-caption">GRUP DISPONSORI</p>
              {promotedGroups.filter((sg) => sg.entityType === 'group').slice(0, 4).map((sg) => (
                <div key={sg.id} className="hc-sponsor-card" style={{ padding: '8px 10px', borderRadius: 10, marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>{sg.name}</strong>
                    <span className="hc-sponsor-badge">Disponsori</span>
                  </div>
                  <small style={{ color: '#475569', fontSize: 11, display: 'block', marginTop: 2 }}>
                    {sg.tagline || `${sg.count} anggota`}
                  </small>
                </div>
              ))}
            </div>
          )}
          {!showCreate && invitations.length > 0 && !showingGroupSearch && (
            <div className="directory-results" style={{ borderBottom: '1px solid var(--border, #e5e7eb)', paddingBottom: 8, marginBottom: 8 }}>
              <p className="list-caption">UNDANGAN GRUP ({invitations.length})</p>
              {invitations.map((inv) => (
                <div key={inv.id} className="person-result" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div className="person-copy">
                    <strong>{inv.targetName}</strong>
                    <small>Diundang oleh {inv.inviterName}</small>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(inv.id, 'accept')}><Check size={13} /> Terima</button>
                    <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(inv.id, 'decline')}><X size={13} /> Tolak</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showCreate ? <form className="group-create-form" onSubmit={(event) => void submitGroup(event)}>
            <div className="create-form-top"><strong>Grup baru</strong><button type="button" className="clear-search" aria-label="Tutup formulir" onClick={() => setShowCreate(false)}><X size={16} /></button></div>
            <label className="form-field"><span>Nama grup</span><input required minLength={2} maxLength={60} value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Misalnya: Tim akhir pekan" /></label>
            <label className="form-field"><span>Deskripsi</span><input maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Tentang grup ini" /></label>
            <label className="form-field"><span>Privasi</span><select value={groupPrivacy} onChange={(e) => setGroupPrivacy(e.target.value as 'public' | 'private')}><option value="public">Publik (Muncul di pencarian)</option><option value="private">Privat (Hanya lewat link / undangan)</option></select></label>
            <label className="search-box"><Search size={15} /><input value={query} onChange={(event) => void findPeople(event.target.value)} placeholder="Cari anggota (email atau nomor HP)" /></label>
            <div className="invite-list">{people.map((person) => <button key={person.id} type="button" className={`invite-person ${selectedIds.includes(person.id) ? 'invite-selected' : ''}`} onClick={() => setSelectedIds((items) => items.includes(person.id) ? items.filter((id) => id !== person.id) : [...items, person.id])}><span className="avatar avatar-small">{initials(person.name)}</span><span><strong>{person.name}</strong><small>Undang ke grup</small></span><span className="invite-check">{selectedIds.includes(person.id) ? 'Diundang' : '+'}</span></button>)}</div>
            {selectedIds.length > 0 && <p className="selected-count">{selectedIds.length} orang akan dikirim undangan</p>}
            {notice && <p className="inline-notice" role="status">{notice}</p>}
            <button className="auth-submit" disabled={busy || selectedIds.length === 0}>{busy ? 'Membuat grup…' : 'Buat grup & kirim undangan'}</button>
          </form> : showingGroupSearch ? (
            <div className="directory-results">
              <p className="list-caption">HASIL PENCARIAN GRUP</p>
              {searchingGroups && <p className="search-hint">Sedang mencari grup…</p>}
              {!searchingGroups && groupResults.length === 0 && <p className="search-hint">Tidak ada grup dengan nama tersebut.</p>}
              {groupResults.map((grp) => (
                <div key={grp.id} className="person-result" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div className="person-copy">
                    <strong>{grp.name}</strong>
                    <small>{grp.memberCount} anggota · {grp.isMember ? 'Sudah bergabung' : grp.pendingInvitationId ? 'Ada undangan menunggu' : 'Hanya bisa join lewat undangan'}</small>
                  </div>
                  {grp.isMember ? (
                    <button type="button" className="hc-btn-small" onClick={() => { setActiveGroupId(grp.id); void findGroups('') }}>Buka Grup</button>
                  ) : grp.pendingInvitationId ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(grp.pendingInvitationId!, 'accept')}><Check size={13} /> Terima Undangan</button>
                      <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(grp.pendingInvitationId!, 'decline')}><X size={13} /> Tolak</button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : groups.length ? groups.map((group) => <button key={group.id} className={`conversation-row ${activeGroupId === group.id ? 'conversation-selected' : ''}`} onClick={() => { setActiveGroupId(group.id); setShowInvite(false); setNotice('') }}><span className="group-avatar" style={{ overflow: 'hidden' }}>{group.avatarUrl ? <img src={group.avatarUrl} alt={group.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Users size={18} />}</span><span className="conversation-copy"><span className="conversation-top"><strong>{group.name}</strong><time>{group.memberCount}</time></span><span className="conversation-bottom"><span>{group.description || `${group.memberCount} anggota`}</span></span></span></button>) : <div className="inbox-empty"><span className="empty-icon"><Users size={21} /></span><strong>Belum ada grup</strong><p>Buat ruang bersama dan undang teman-temanmu.</p><button className="welcome-cta" onClick={() => setShowCreate(true)}>Buat grup <Plus size={16} /></button></div>}
        </div>
      </section>

      <section className="chat-panel" aria-label={activeGroup ? `Grup ${activeGroup.name}` : 'Ruang grup'}>
        {activeGroup ? <>
          <header className="chat-header">
            <button className="mobile-back" aria-label="Kembali ke daftar grup" onClick={() => setActiveGroupId('')}><ArrowLeft size={19} /></button>
            <span className="group-avatar" style={{ overflow: 'hidden' }}>{activeGroup.avatarUrl ? <img src={activeGroup.avatarUrl} alt={activeGroup.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Users size={18} />}</span>
            <button type="button" className="chat-contact" onClick={() => setGroupProfileId(activeGroup.id)} style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0 }} title="Lihat profil publik grup">
              <h2>{activeGroup.name}{activeGroupMuted && <VolumeX size={14} style={{ marginLeft: 6, verticalAlign: '-2px', opacity: .65 }} />}</h2>
              <span>{activeGroup.memberCount} anggota · {activeGroup.privacy === 'private' ? 'Privat' : 'Publik'} · {activeGroup.description || 'Ruang obrolan bersama'}</span>
            </button>
            <div className="chat-header-actions">
              {pinnedState.canPin && activeGroup && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Hapus semua riwayat pesan grup"
                  title="Hapus semua riwayat pesan grup"
                  onClick={async () => {
                    if (!window.confirm(`Hapus semua riwayat pesan di grup ${activeGroup.name}?`)) return
                    try {
                      await clearGroupMessages(activeGroup.id)
                      await setPinnedItem('group', activeGroup.id, null)
                      await Promise.all([mutateMessages(), mutateGroups(), mutatePin()])
                      setNotice('Semua riwayat pesan grup telah dihapus.')
                    } catch (err) {
                      setNotice(err instanceof Error ? err.message : 'Gagal menghapus riwayat pesan.')
                    }
                  }}
                >
                  <Trash2 size={17} />
                </button>
              )}
              <button className="icon-button" aria-label="Bagikan link grup" title="Bagikan link grup" onClick={() => void handleShareGroup()}><Share2 size={18} /></button>
              {activeGroup.ownerId === user.id && (
                <>
                  <button className="icon-button" aria-label="Undang anggota" title="Undang anggota (email/HP)" onClick={() => setShowInvite((v) => !v)}><UserPlus size={18} /></button>
                  <Link className="icon-button" href="/groups/manage" aria-label="Pengaturan grup" title="Pengaturan grup (logo, banner, dll)"><Settings size={18} /></Link>
                </>
              )}
              <button className="icon-button" aria-label={activeGroupMuted ? 'Aktifkan notifikasi grup' : 'Mode silent grup'} title={activeGroupMuted ? 'Aktifkan notifikasi grup' : 'Mode silent grup'} onClick={async () => { const res = await toggleMuteThread('group', activeGroup.id); await mutateMutedGroups(); setNotice(res.muted ? 'Grup disenyapkan.' : 'Notifikasi grup diaktifkan.') }}>{activeGroupMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
            </div>
          </header>
          {showInvite && activeGroup.ownerId === user.id && (
            <form onSubmit={(e) => void handleSendInvite(e)} style={{ display: 'flex', gap: 8, padding: '8px 14px', borderBottom: '1px solid var(--border, #e5e7eb)', alignItems: 'center' }}>
              <input value={inviteTarget} onChange={(e) => setInviteTarget(e.target.value)} placeholder="Masukkan email atau nomor HP yang diundang" required style={{ flex: 1, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border, #d1d5db)' }} />
              <button type="submit" className="hc-btn-small" disabled={busy}><UserPlus size={14} /> Kirim Undangan</button>
              <button type="button" className="clear-search" onClick={() => setShowInvite(false)} aria-label="Tutup"><X size={15} /></button>
            </form>
          )}
          <AdBanner placement="group" />
          {pinnedState.itemId && (() => {
            const pinnedMsg = messages.find((m) => m.id === pinnedState.itemId)
            if (!pinnedMsg) return null
            return (
              <div className="pinned-banner" role="region" aria-label="Pesan disematkan">
                <Pin size={14} className="pinned-banner-icon" />
                <div className="pinned-banner-copy">
                  <strong>Pesan disematkan · {pinnedMsg.senderName}</strong>
                  <span>{pinnedMsg.body}</span>
                </div>
                {pinnedState.canPin && activeGroup && (
                  <button
                    type="button"
                    className="clear-search"
                    aria-label="Lepas sematan"
                    title="Lepas sematan"
                    onClick={async () => {
                      await setPinnedItem('group', activeGroup.id, null)
                      await mutatePin()
                      setNotice('Sematan pesan dilepas.')
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )
          })()}
          <div className="message-area" aria-live="polite"><div className="conversation-intro" style={activeGroup.bannerUrl ? { backgroundImage: `linear-gradient(rgba(0,0,0,0.42), rgba(0,0,0,0.62)), url(${activeGroup.bannerUrl})`, backgroundSize: 'cover', backgroundPosition: 'center', color: '#fff', borderRadius: 16, padding: 20 } : undefined}><span className="group-avatar group-avatar-large" style={{ overflow: 'hidden' }}>{activeGroup.avatarUrl ? <img src={activeGroup.avatarUrl} alt={activeGroup.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Users size={21} />}</span><strong>{activeGroup.name}</strong><span>{activeGroup.memberCount} anggota</span><p>Awal dari obrolan bersama yang menyenangkan.</p></div>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`message-group-row ${message.senderId === user.id ? 'message-mine' : ''}`}
                onTouchStart={() => startLongPress(message)}
                onTouchEnd={cancelLongPress}
                onTouchMove={cancelLongPress}
                onTouchCancel={cancelLongPress}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setReplyTo(message)
                }}
              >
                <div className="group-sender-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {message.senderId === user.id ? (
                    <>
                      <span className="avatar avatar-small" style={{ width: 20, height: 20, fontSize: 9, overflow: 'hidden', flexShrink: 0 }}>
                        {user.image ? <img src={user.image} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials(user.name)}
                      </span>
                      <span>Kamu</span>
                    </>
                  ) : (
                    <button type="button" onClick={() => setProfileUserId(message.senderId)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, font: 'inherit', color: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span className="avatar avatar-small" style={{ width: 20, height: 20, fontSize: 9, overflow: 'hidden', flexShrink: 0 }}>
                        {message.senderImage ? <img src={message.senderImage} alt={message.senderName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials(message.senderName)}
                      </span>
                      <span style={{ textDecoration: 'underline' }}>{message.senderName}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReplyTo(message)}
                    aria-label="Balas pesan"
                    title="Balas pesan (atau klik & tahan di HP)"
                    style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, color: 'inherit', opacity: 0.65, display: 'inline-flex', alignItems: 'center' }}
                  >
                    <Reply size={12} />
                  </button>
                  {pinnedState.canPin && activeGroup && (
                    <button
                      type="button"
                      onClick={async () => {
                        const nextId = pinnedState.itemId === message.id ? null : message.id
                        try {
                          await setPinnedItem('group', activeGroup.id, nextId)
                          await mutatePin()
                          setNotice(nextId ? 'Pesan berhasil disematkan.' : 'Sematan pesan dilepas.')
                        } catch (err) {
                          setNotice(err instanceof Error ? err.message : 'Gagal menyematkan pesan.')
                        }
                      }}
                      aria-label={pinnedState.itemId === message.id ? 'Lepas sematan' : 'Sematkan pesan'}
                      title={pinnedState.itemId === message.id ? 'Lepas sematan' : 'Sematkan pesan (Admin/Moderator)'}
                      style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, color: pinnedState.itemId === message.id ? '#0b8473' : 'inherit', opacity: pinnedState.itemId === message.id ? 1 : 0.65, display: 'inline-flex', alignItems: 'center' }}
                    >
                      <Pin size={12} />
                    </button>
                  )}
                </div>
                <div className={`message-bubble ${message.senderId === user.id ? 'bubble-mine' : 'bubble-theirs'}`} style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                  {message.replyTo && (
                    <div
                      style={{
                        borderLeft: '3px solid #108b78',
                        background: 'rgba(0,0,0,0.06)',
                        borderRadius: 6,
                        padding: '4px 8px',
                        marginBottom: 6,
                        fontSize: 12,
                      }}
                    >
                      <strong style={{ display: 'block', fontSize: 11 }}>{message.replyTo.senderName}</strong>
                      <span style={{ opacity: 0.85 }}>{message.replyTo.body.length > 90 ? `${message.replyTo.body.slice(0, 90)}…` : message.replyTo.body}</span>
                    </div>
                  )}
                  <p>{message.body}</p>
                  {message.attachment && (() => {
                    const cat = getAttachmentCategory(message.attachment.contentType, message.attachment.filename)
                    const fileUrl = `/api/file?id=${encodeURIComponent(message.attachment.id)}`
                    if (cat === 'audio') return <audio controls preload="metadata" src={fileUrl} style={{ maxWidth: 240, width: '100%', height: 36, marginTop: 4 }} />
                    if (cat === 'video') return <video className="message-video" controls preload="metadata" src={fileUrl} />
                    if (cat === 'image') return <a className="message-attachment" href={fileUrl} target="_blank" rel="noreferrer"><img src={fileUrl} alt={message.attachment.filename} /></a>
                    return <a className="file-attachment-card" href={`${fileUrl}&download=1`} target="_blank" rel="noreferrer"><span className="file-card-info"><strong>{message.attachment.filename}</strong><small>{getAttachmentLabel(message.attachment.contentType, message.attachment.filename)} · {formatFileSize(message.attachment.byteSize)}</small></span></a>
                  })()}
                  <span className="message-meta"><time>{timeLabel(message.createdAt)}</time>{message.senderId === user.id && <CheckCheck size={14} aria-label={message.readAt ? 'Dibaca' : 'Terkirim'} />}</span>
                </div>
              </div>
            ))}<div ref={bottomRef} /></div>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          {replyTo && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                margin: '0 14px 6px',
                padding: '7px 12px',
                borderLeft: '3px solid #108b78',
                background: 'rgba(16,139,120,0.08)',
                borderRadius: 10,
                fontSize: 13,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: 12 }}>Membalas {replyTo.senderId === user.id ? 'Diri sendiri' : replyTo.senderName}</strong>
                <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.8 }}>
                  {replyTo.body}
                </span>
              </div>
              <button type="button" className="clear-search" onClick={() => setReplyTo(null)} aria-label="Batal membalas">
                <X size={15} />
              </button>
            </div>
          )}
          <form className="composer" onSubmit={(event) => void submitMessage(event)}><input ref={fileRef} className="file-input-hidden" type="file" accept={ATTACHMENT_ACCEPT} aria-label="Pilih lampiran" onChange={(event) => setPendingFile(event.target.files?.[0] ?? null)} /><div className="composer-tools">
              <button type="button" className="composer-tool" aria-label="Panggilan suara grup" title="Panggilan suara grup" onClick={async () => { setActiveCall('voice'); try { await sendGroupMessage(activeGroup.id, '📞 Memulai panggilan suara grup'); await mutateMessages() } catch {} }}><Phone size={19} /></button>
              <button type="button" className="composer-tool" aria-label="Panggilan video grup" title="Panggilan video grup" onClick={async () => { setActiveCall('video'); try { await sendGroupMessage(activeGroup.id, '🎥 Memulai panggilan video grup'); await mutateMessages() } catch {} }}><Video size={19} /></button>
              <button type="button" className="composer-tool" aria-label="Lampirkan file" onClick={() => fileRef.current?.click()}><Paperclip size={19} /></button>
              <EmojiPickerButton onSelect={(emoji) => setDraft((value) => `${value}${emoji}`)} />
              <button type="button" className="composer-tool" aria-label="Kirim gift ke grup" title="Kirim gift ke grup (masuk ke admin grup)" onClick={() => setShowGiftModal(true)}><Gift size={19} /></button>
            </div><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleKey} rows={1} maxLength={4000} aria-label="Tulis pesan grup" placeholder={pendingFile ? `Lampiran: ${pendingFile.name}` : 'Tulis pesan grup…'} /><VoiceRecordButton
              disabled={busy}
              onError={(m) => setNotice(m)}
              onRecorded={async (audioFile) => {
                if (!activeGroup) return
                setBusy(true)
                try {
                  const uploaded = await uploadAttachment(audioFile)
                  await sendGroupMessage(activeGroup.id, '🎤 Pesan suara', uploaded.id, replyTo?.id)
                  setReplyTo(null)
                  await Promise.all([mutateMessages(), mutateGroups()])
                  setNotice('')
                } catch (err) {
                  setNotice(err instanceof Error ? err.message : 'Pesan suara gagal dikirim.')
                } finally {
                  setBusy(false)
                }
              }}
            />
            <button type="submit" className="send-button" aria-label="Kirim pesan grup" disabled={(!draft.trim() && !pendingFile) || busy}><Send size={17} /></button></form>
          <p className="composer-note">Enter untuk mengirim <span>·</span> Shift + Enter untuk baris baru</p>
        </> : <div className="welcome-panel"><div className="welcome-art"><span className="welcome-icon"><Users size={31} /></span></div><span className="section-kicker">OBROLAN BARENG</span><h2>Lebih ramai,<br />lebih <em>seru.</em></h2><p>Pilih grup yang sudah ada, cari nama grup, atau buat ruang baru bersama teman-temanmu.</p></div>}
      </section>
      {activeCall && activeGroup && (
        <GroupCallModal
          groupId={activeGroup.id}
          groupName={activeGroup.name}
          currentUserId={user.id}
          callType={activeCall}
          onClose={() => setActiveCall(null)}
        />
      )}
      {showGiftModal && activeGroup && (
        <GroupGiftModal
          targetKind="grup"
          targetName={activeGroup.name}
          ownerId={activeGroup.ownerId}
          currentUserId={user.id}
          onClose={() => setShowGiftModal(false)}
          onSent={async ({ giftLabel, amount, note }) => {
            const giftText = `🎁 Mengirim gift ${giftLabel} sebesar Rp${amount.toLocaleString('id-ID')} untuk grup ${activeGroup.name}${note ? ` — ${note}` : ''}`
            await sendGroupMessage(activeGroup.id, giftText)
            await Promise.all([mutateMessages(), mutateGroups()])
            setNotice(`Gift ${giftLabel} berhasil dikirim ke grup ${activeGroup.name} (saldo masuk ke admin grup).`)
          }}
        />
      )}
      {profileUserId && (
        <PublicProfileModal
          userId={profileUserId}
          currentUserId={user.id}
          onClose={() => setProfileUserId(null)}
        />
      )}
      {groupProfileId && (
        <EntityProfileModal
          kind="group"
          entityId={groupProfileId}
          currentUserId={user.id}
          onClose={() => setGroupProfileId(null)}
        />
      )}
    </main>
  )
}
