'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR from 'swr'
import {
  ArrowLeft, Check, CheckCheck, Gift, Globe2, MessageCircle, MoreVertical, Paperclip, Plus,
  Copy, Download, ExternalLink, Maximize2, Pencil, Phone, Pin, Reply, Trash2, Search, Send, Settings, Share2, UserPlus, Users, Video, Volume2, VolumeX, X,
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
import { clearGroupMessages, deleteGroupMessage, editGroupMessage } from '@/app/actions/groups'
import { LinkPreviewCard, extractFirstUrl } from '@/components/link-preview-card'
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

function formatRelativeTime(date: Date | string) {
  const d = new Date(date)
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000))
  if (diffSec < 60) return 'Baru saja'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} menit yg lalu`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} jam yg lalu`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 7) return `${diffDay} hari yg lalu`
  const diffWeek = Math.floor(diffDay / 7)
  if (diffWeek < 4) return `${diffWeek} minggu yg lalu`
  const diffMonth = Math.floor(diffDay / 30)
  if (diffMonth < 12) return `${diffMonth} bulan yg lalu`
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}

function timeLabel(value: Date | string) {
  return formatRelativeTime(value)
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
  const [showHeaderMore, setShowHeaderMore] = useState(false)
  const [groupProfileId, setGroupProfileId] = useState<string | null>(null)
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null)
  const [actionMsgId, setActionMsgId] = useState<string | null>(null)
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [shareMsg, setShareMsg] = useState<GroupMessage | null>(null)
  const [lightboxMsg, setLightboxMsg] = useState<GroupMessage | null>(null)
  const [dismissedPreviewUrl, setDismissedPreviewUrl] = useState<string | null>(null)
  const [composerHeight, setComposerHeight] = useState<number | null>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const dragStartYRef = useRef<number | null>(null)
  const dragStartHeightRef = useRef<number>(42)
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
    } catch (err) {
      setDraft(text)
      setPendingFile(file)
      setReplyTo(replyTarget)
      setNotice(err instanceof Error ? err.message : 'Pesan grup belum terkirim. Periksa lampiran dan coba lagi.')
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

  function startGroupComposerResize(clientY: number) {
    dragStartYRef.current = clientY
    dragStartHeightRef.current = composerRef.current?.getBoundingClientRect().height ?? 42
    const onMove = (event: PointerEvent) => {
      if (dragStartYRef.current === null) return
      const delta = dragStartYRef.current - event.clientY
      const maxH = Math.min(Math.round(window.innerHeight * 0.55), 420)
      setComposerHeight(Math.max(36, Math.min(maxH, Math.round(dragStartHeightRef.current + delta))))
    }
    const onUp = () => {
      dragStartYRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  async function copyGroupMessage(message: GroupMessage) {
    try {
      const text = message.attachment
        ? `${message.body ? `${message.body}\n` : ''}${window.location.origin}/api/file?id=${encodeURIComponent(message.attachment.id)}`
        : message.body
      await navigator.clipboard.writeText(text)
      setNotice('Disalin ke clipboard.')
    } catch {
      setNotice('Gagal menyalin pesan.')
    }
  }

  async function saveGroupEdit() {
    if (!editingMsgId || !editDraft.trim()) return
    try {
      await editGroupMessage(editingMsgId, editDraft.trim())
      setEditingMsgId(null)
      setEditDraft('')
      setActionMsgId(null)
      await Promise.all([mutateMessages(), mutateGroups()])
      setNotice('Pesan grup diperbarui.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengedit pesan.')
    }
  }

  async function removeGroupMessage(message: GroupMessage) {
    if (!window.confirm('Hapus pesan ini?')) return
    try {
      await deleteGroupMessage(message.id)
      setActionMsgId(null)
      setLightboxMsg(null)
      await Promise.all([mutateMessages(), mutateGroups()])
      setNotice('Pesan dihapus.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menghapus pesan.')
    }
  }

  return (
    <main className={`chat-app groups-app ${activeGroupId ? 'has-active-chat' : ''}`}>
      <AppRail />

      <section className="inbox-panel" aria-label="Grup percakapan">
        <header className="inbox-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="search-box" htmlFor="group-name-search" style={{ flex: 1, minWidth: 0 }}>
              <Search size={16} aria-hidden="true" />
              <input id="group-name-search" type="search" value={groupQuery} onChange={(e) => void findGroups(e.target.value)} placeholder="Cari nama grup" autoComplete="off" />
              {groupQuery && <button type="button" className="clear-search" onClick={() => void findGroups('')} aria-label="Hapus pencarian grup"><X size={15} /></button>}
            </label>
            <Link className="new-chat-button" style={{ flexShrink: 0 }} href="/groups/manage" aria-label="Pengaturan grup" title="Pengaturan grup (logo, banner, dll)"><Settings size={17} /></Link>
            <button className="new-chat-button" style={{ flexShrink: 0 }} aria-label="Buat grup baru" onClick={() => { setShowCreate((value) => !value); setNotice('') }}><Plus size={19} /></button>
          </div>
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
          ) : groups.length ? groups.map((group) => <button key={group.id} className={`conversation-row ${activeGroupId === group.id ? 'conversation-selected' : ''}`} onClick={() => { setActiveGroupId(group.id); setShowInvite(false); setNotice('') }}><span role="button" tabIndex={0} title={`Lihat profil publik ${group.name}`} aria-label={`Lihat profil publik ${group.name}`} style={{ cursor: 'pointer', flexShrink: 0, display: 'inline-flex' }} onClick={(e) => { e.stopPropagation(); setGroupProfileId(group.id) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setGroupProfileId(group.id) } }}><span className="group-avatar" style={{ overflow: 'hidden' }}>{group.avatarUrl ? <img src={group.avatarUrl} alt={group.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Users size={18} />}</span></span><span className="conversation-copy"><span className="conversation-top"><strong>{group.name}</strong><time>{group.memberCount}</time></span><span className="conversation-bottom"><span>{group.description || `${group.memberCount} anggota`}</span></span></span></button>) : <div className="inbox-empty"><span className="empty-icon"><Users size={21} /></span><strong>Belum ada grup</strong><p>Buat ruang bersama dan undang teman-temanmu.</p><button className="welcome-cta" onClick={() => setShowCreate(true)}>Buat grup <Plus size={16} /></button></div>}
        </div>
      </section>

      <section className="chat-panel" aria-label={activeGroup ? `Grup ${activeGroup.name}` : 'Ruang grup'}>
        {activeGroup ? <>
          <header className="chat-header">
            <button className="mobile-back" aria-label="Kembali ke daftar grup" onClick={() => setActiveGroupId('')}><ArrowLeft size={19} /></button>
            <button type="button" onClick={() => setGroupProfileId(activeGroup.id)} aria-label={`Lihat profil publik ${activeGroup.name}`} title="Lihat profil publik grup" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', flexShrink: 0 }}>
              <span className="group-avatar" style={{ overflow: 'hidden' }}>{activeGroup.avatarUrl ? <img src={activeGroup.avatarUrl} alt={activeGroup.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Users size={18} />}</span>
            </button>
            <button type="button" className="chat-contact" onClick={() => setGroupProfileId(activeGroup.id)} style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0 }} title="Lihat profil publik grup">
              <h2>{activeGroup.name}{activeGroupMuted && <VolumeX size={14} style={{ marginLeft: 6, verticalAlign: '-2px', opacity: .65 }} />}</h2>
              <span>{activeGroup.memberCount} anggota · {activeGroup.privacy === 'private' ? 'Privat' : 'Publik'} · {activeGroup.description || 'Ruang obrolan bersama'}</span>
            </button>
            <div className="chat-header-actions" style={{ position: 'relative' }}>
              <button type="button" className="icon-button" aria-label="Panggilan suara grup" title="Panggilan suara grup" onClick={async () => { setShowHeaderMore(false); setActiveCall('voice'); try { await sendGroupMessage(activeGroup.id, '📞 Memulai panggilan suara grup'); await mutateMessages() } catch {} }}><Phone size={18} /></button>
              <button type="button" className="icon-button" aria-label="Panggilan video grup" title="Panggilan video grup" onClick={async () => { setShowHeaderMore(false); setActiveCall('video'); try { await sendGroupMessage(activeGroup.id, '🎥 Memulai panggilan video grup'); await mutateMessages() } catch {} }}><Video size={18} /></button>
              {pinnedState.canPin && activeGroup && (
                <button
                  type="button"
                  className="icon-button chat-action-desktop"
                  aria-label="Hapus riwayat pesan grup (hanya untuk saya)"
                  title="Hapus riwayat pesan grup (hanya untuk saya)"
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
              <button type="button" className="icon-button chat-action-desktop" aria-label="Bagikan link grup" title="Bagikan link grup" onClick={() => void handleShareGroup()}><Share2 size={18} /></button>
              {activeGroup.ownerId === user.id && (
                <>
                  <button type="button" className="icon-button chat-action-desktop" aria-label="Undang anggota" title="Undang anggota (email/HP)" onClick={() => setShowInvite((v) => !v)}><UserPlus size={18} /></button>
                  <Link className="icon-button chat-action-desktop" href="/groups/manage" aria-label="Pengaturan grup" title="Pengaturan grup (logo, banner, dll)"><Settings size={18} /></Link>
                </>
              )}
              <button type="button" className="icon-button chat-action-desktop" aria-label={activeGroupMuted ? 'Aktifkan notifikasi grup' : 'Mode silent grup'} title={activeGroupMuted ? 'Aktifkan notifikasi grup' : 'Mode silent grup'} onClick={async () => { const res = await toggleMuteThread('group', activeGroup.id); await mutateMutedGroups(); setNotice(res.muted ? 'Grup disenyapkan.' : 'Notifikasi grup diaktifkan.') }}>{activeGroupMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
              <button
                type="button"
                className="icon-button chat-action-mobile-toggle"
                aria-label="Menu opsi grup"
                aria-expanded={showHeaderMore}
                title="Opsi grup lainnya"
                onClick={() => setShowHeaderMore((v) => !v)}
              >
                <MoreVertical size={18} />
              </button>
              {showHeaderMore && (
                <div className="chat-header-more-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => { setShowHeaderMore(false); void handleShareGroup() }}>
                    <Share2 size={16} /> <span>Bagikan grup</span>
                  </button>
                  {activeGroup.ownerId === user.id && (
                    <>
                      <button type="button" role="menuitem" onClick={() => { setShowHeaderMore(false); setShowInvite((v) => !v) }}>
                        <UserPlus size={16} /> <span>Undang anggota</span>
                      </button>
                      <Link href="/groups/manage" role="menuitem" onClick={() => setShowHeaderMore(false)}>
                        <Settings size={16} /> <span>Pengaturan grup</span>
                      </Link>
                    </>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setShowHeaderMore(false)
                      const res = await toggleMuteThread('group', activeGroup.id)
                      await mutateMutedGroups()
                      setNotice(res.muted ? 'Grup disenyapkan.' : 'Notifikasi grup diaktifkan.')
                    }}
                  >
                    {activeGroupMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    <span>{activeGroupMuted ? 'Aktifkan notifikasi' : 'Senyapkan grup'}</span>
                  </button>
                  {pinnedState.canPin && (
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={async () => {
                        setShowHeaderMore(false)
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
                      <Trash2 size={16} /> <span>Hapus riwayat</span>
                    </button>
                  )}
                </div>
              )}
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
                  setActionMsgId(message.id)
                }}
              >
                <div className="group-sender-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {message.senderId === user.id ? (
                    <button type="button" onClick={() => setProfileUserId(user.id)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, font: 'inherit', color: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 5 }} title="Lihat profil publik">
                      <span className="avatar avatar-small" style={{ width: 20, height: 20, fontSize: 9, overflow: 'hidden', flexShrink: 0 }}>
                        {user.image ? <img src={user.image} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials(user.name)}
                      </span>
                      <span>Kamu</span>
                    </button>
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
                <div id={`gmsg-${message.id}`} className={`message-bubble ${message.senderId === user.id ? 'bubble-mine' : 'bubble-theirs'} ${(message.body?.trim().startsWith('🎁') || /mengirim gift/i.test(message.body || '')) ? 'message-bubble-gift' : ''}`} style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                  {message.replyTo && (
                    <button
                      type="button"
                      className="reply-quote-box is-clickable"
                      title="Klik untuk menuju pesan tujuan"
                      onClick={(e) => {
                        e.stopPropagation()
                        const targetEl = document.getElementById(`gmsg-${message.replyTo?.id ?? ''}`)
                        if (targetEl) {
                          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          targetEl.classList.remove('message-highlight-flash')
                          void targetEl.getBoundingClientRect()
                          targetEl.classList.add('message-highlight-flash')
                          window.setTimeout(() => targetEl.classList.remove('message-highlight-flash'), 1700)
                        }
                      }}
                    >
                      <strong>{message.replyTo.senderName}</strong>
                      <span>{message.replyTo.body.length > 90 ? `${message.replyTo.body.slice(0, 90)}…` : message.replyTo.body}</span>
                    </button>
                  )}
                  {message.attachment && (() => {
                    const cat = getAttachmentCategory(message.attachment.contentType, message.attachment.filename)
                    const fileUrl = `/api/file?id=${encodeURIComponent(message.attachment.id)}`
                    if (cat === 'audio') return <audio controls preload="metadata" src={fileUrl} style={{ maxWidth: 240, width: '100%', height: 36, marginTop: 4 }} />
                    if (cat === 'video') return <video className="message-video" controls preload="metadata" src={fileUrl} />
                    if (cat === 'image') return <button type="button" className="message-attachment-btn" onClick={(e) => { e.stopPropagation(); setActionMsgId(message.id) }}><img src={fileUrl} alt={message.attachment.filename} /></button>
                    return <button type="button" className="file-attachment-card file-attachment-btn" onClick={(e) => { e.stopPropagation(); setActionMsgId(message.id) }}><span className="file-card-info"><strong>{message.attachment.filename}</strong><small>{getAttachmentLabel(message.attachment.contentType, message.attachment.filename)} · {formatFileSize(message.attachment.byteSize)}</small></span><Download size={15} className="file-card-dl" /></button>
                  })()}
                  <p>{message.body}</p>
                  {(() => {
                    const msgUrl = message.body ? extractFirstUrl(message.body) : null
                    return msgUrl ? <LinkPreviewCard url={msgUrl} compact /> : null
                  })()}
                  <span className="message-meta"><time>{timeLabel(message.createdAt)}</time>{message.senderId === user.id && <CheckCheck size={14} className={`msg-tick ${message.readAt ? 'is-read' : 'is-delivered'}`} aria-label={message.readAt ? 'Dibaca' : 'Terkirim'} />}</span>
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
                borderLeft: '3px solid #0ea5e9',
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
          {(() => {
            const draftUrl = extractFirstUrl(draft)
            if (!draftUrl || draftUrl === dismissedPreviewUrl) return null
            return (
              <div className="composer-link-preview-wrap">
                <LinkPreviewCard url={draftUrl} onDismiss={() => setDismissedPreviewUrl(draftUrl)} />
              </div>
            )
          })()}
          <form className="composer composer-resizable" onSubmit={(event) => void submitMessage(event)}>
            <div
              className="composer-resize-handle"
              role="separator"
              aria-label="Tarik untuk mengubah tinggi kolom pesan"
              title="Tarik ke atas/bawah untuk melebarkan kolom pesan"
              onPointerDown={(e) => { e.preventDefault(); startGroupComposerResize(e.clientY) }}
              onDoubleClick={() => setComposerHeight(null)}
            /><input ref={fileRef} className="file-input-hidden" type="file" accept={ATTACHMENT_ACCEPT} aria-label="Pilih lampiran" onChange={(event) => setPendingFile(event.target.files?.[0] ?? null)} /><div className="composer-tools">
              <button type="button" className="composer-tool" aria-label="Lampirkan file" onClick={() => fileRef.current?.click()}><Paperclip size={19} /></button>
              <EmojiPickerButton onSelect={(emoji) => setDraft((value) => `${value}${emoji}`)} />
              <button type="button" className="composer-tool gift-gold-btn" aria-label="Kirim gift ke grup" title="Kirim gift ke grup (masuk ke admin grup)" onClick={() => setShowGiftModal(true)}><Gift size={19} /></button>
            </div><textarea ref={composerRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleKey} rows={1} maxLength={4000} style={composerHeight ? { height: composerHeight, maxHeight: '55vh' } : undefined} aria-label="Tulis pesan grup" placeholder={pendingFile ? `Lampiran: ${pendingFile.name}` : 'Tulis pesan grup…'} /><VoiceRecordButton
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
            const giftText = `🎁 Mengirim gift ${giftLabel} sebesar ${amount.toLocaleString('id-ID')} Koin untuk grup ${activeGroup.name}${note ? ` — ${note}` : ''}`
            try {
              await sendGroupMessage(activeGroup.id, giftText)
            } catch {
              // Coins already transferred; ignore transient chat-bubble failure
            }
            await Promise.all([mutateMessages(), mutateGroups()])
            setNotice(`Gift ${giftLabel} sebesar ${amount.toLocaleString('id-ID')} Koin berhasil dikirim ke grup ${activeGroup.name} (saldo masuk ke admin grup).`)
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
      {actionMsgId && (() => {
        const target = messages.find((m) => m.id === actionMsgId)
        if (!target) return null
        const isImg = Boolean(target.attachment?.contentType.startsWith('image/'))
        const canModify = target.senderId === user.id || pinnedState.canPin
        return (
          <div className="msg-action-backdrop" onClick={() => { setActionMsgId(null); setEditingMsgId(null) }}>
            <div className="msg-action-popup" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              {editingMsgId === target.id ? (
                <form className="msg-edit-form" onSubmit={(e) => { e.preventDefault(); void saveGroupEdit() }}>
                  <input type="text" value={editDraft} onChange={(e) => setEditDraft(e.target.value)} maxLength={4000} autoFocus placeholder="Edit pesan…" />
                  <div className="msg-edit-actions">
                    <button type="button" className="hc-btn-small" onClick={() => { setEditingMsgId(null); setEditDraft('') }}>Batal</button>
                    <button type="submit" className="hc-btn-small is-primary" disabled={!editDraft.trim()}>Simpan</button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="msg-action-preview">{(target.attachment?.filename || target.body).slice(0, 72)}</p>
                  <div className="message-icon-actions is-compact" role="toolbar">
                    <button type="button" className="msg-icon-btn" title="Balas" aria-label="Balas" onClick={() => { setReplyTo(target); setActionMsgId(null); composerRef.current?.focus() }}><Reply size={16} /></button>
                    <button type="button" className="msg-icon-btn" title="Salin" aria-label="Salin" onClick={() => { void copyGroupMessage(target); setActionMsgId(null) }}><Copy size={16} /></button>
                    <button type="button" className="msg-icon-btn" title="Bagikan ke orang/grup lain" aria-label="Bagikan" onClick={() => { setShareMsg(target); setActionMsgId(null) }}><Share2 size={16} /></button>
                    {target.attachment && <a className="msg-icon-btn" href={`/api/file?id=${encodeURIComponent(target.attachment.id)}&download=1`} download={target.attachment.filename} title="Unduh"><Download size={16} /></a>}
                    {isImg && <button type="button" className="msg-icon-btn" title="Lihat penuh" onClick={() => { setLightboxMsg(target); setActionMsgId(null) }}><Maximize2 size={16} /></button>}
                    {target.attachment && !isImg && <a className="msg-icon-btn" href={`/api/file?id=${encodeURIComponent(target.attachment.id)}`} target="_blank" rel="noreferrer" title="Buka file"><ExternalLink size={16} /></a>}
                    {pinnedState.canPin && activeGroup && (
                      <button type="button" className="msg-icon-btn" title={pinnedState.itemId === target.id ? 'Lepas sematan' : 'Pin pesan'} onClick={async () => {
                        const nextId = pinnedState.itemId === target.id ? null : target.id
                        await setPinnedItem('group', activeGroup.id, nextId)
                        await mutatePin()
                        setActionMsgId(null)
                        setNotice(nextId ? 'Pesan disematkan.' : 'Sematan dilepas.')
                      }}><Pin size={16} /></button>
                    )}
                    {target.senderId === user.id && <button type="button" className="msg-icon-btn" title="Edit pesan" onClick={() => { setEditingMsgId(target.id); setEditDraft(target.body) }}><Pencil size={16} /></button>}
                    {canModify && <button type="button" className="msg-icon-btn is-danger" title="Hapus pesan" onClick={() => void removeGroupMessage(target)}><Trash2 size={16} /></button>}
                    <button type="button" className="msg-icon-btn" title="Tutup" onClick={() => setActionMsgId(null)}><X size={16} /></button>
                  </div>
                </>
              )}
            </div>
          </div>
        )
      })()}

      {lightboxMsg?.attachment && (
        <div className="lightbox-backdrop" onClick={() => setLightboxMsg(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <img src={`/api/file?id=${encodeURIComponent(lightboxMsg.attachment.id)}`} alt={lightboxMsg.attachment.filename} className="lightbox-image" />
            <div className="lightbox-toolbar">
              <div className="message-icon-actions">
                <button type="button" className="msg-icon-btn" title="Salin" onClick={() => void copyGroupMessage(lightboxMsg)}><Copy size={16} /></button>
                <a className="msg-icon-btn" href={`/api/file?id=${encodeURIComponent(lightboxMsg.attachment.id)}&download=1`} download={lightboxMsg.attachment.filename} title="Unduh"><Download size={16} /></a>
                <button type="button" className="msg-icon-btn" title="Tutup" onClick={() => setLightboxMsg(null)}><X size={16} /></button>
              </div>
            </div>
          </div>
        </div>
      )}

      {shareMsg && (
        <div className="share-modal-backdrop" onClick={() => setShareMsg(null)}>
          <div className="share-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="share-modal-header">
              <h3>Bagikan ke grup lain</h3>
              <button type="button" className="clear-search" onClick={() => setShareMsg(null)}><X size={16} /></button>
            </div>
            <div className="share-modal-actions">
              <button type="button" className="share-quick-btn" onClick={() => void copyGroupMessage(shareMsg)}><Copy size={15} /> Salin</button>
            </div>
            <div className="share-recipient-list">
              {groups.map((g) => (
                <button key={g.id} type="button" className="share-recipient-row" onClick={async () => {
                  try {
                    await sendGroupMessage(g.id, shareMsg.body, shareMsg.attachment?.id)
                    await mutateGroups()
                    setNotice(`Dibagikan ke grup ${g.name}.`)
                    setShareMsg(null)
                  } catch {
                    setNotice('Gagal membagikan pesan.')
                  }
                }}>
                  <span className="group-avatar" style={{ width: 28, height: 28, borderRadius: 9 }}><Users size={14} /></span>
                  <span>{g.name}</span>
                  <Send size={14} className="share-send-icon" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
