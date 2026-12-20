'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR from 'swr'
import { ArrowLeft, CheckCheck, Globe2, MessageCircle, Paperclip, Plus, Search, Send, Users, X } from 'lucide-react'
import { createGroup, getGroupMessages, getGroups, sendGroupMessage, type GroupMessage, type GroupSummary } from '@/app/actions/groups'
import { searchPeople } from '@/app/actions/chat'
import { authClient } from '@/lib/auth-client'
import { AppRail } from '@/components/app-rail'
import { AdBanner } from '@/components/ad-banner'
import { getMutedIds, toggleMuteThread } from '@/app/actions/features'
import { Volume2, VolumeX } from 'lucide-react'
import { uploadAttachment } from '@/lib/upload-client'

type Person = { id: string; name: string; image: string | null }
type Props = { user: { id: string; name: string; email: string }; initialGroups: GroupSummary[] }

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
}

function timeLabel(value: Date | string) {
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

export function GroupsHub({ user, initialGroups }: Props) {
  const [activeGroupId, setActiveGroupId] = useState(initialGroups[0]?.id ?? '')
  const [showCreate, setShowCreate] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [description, setDescription] = useState('')
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const { data: mutedGroupIds = [], mutate: mutateMutedGroups } = useSWR<string[]>('muted-groups', () => getMutedIds('group'))
  const activeGroupMuted = Boolean(activeGroupId && mutedGroupIds.includes(activeGroupId))
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const searchSequence = useRef(0)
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

  async function submitGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      const id = await createGroup(groupName, description, selectedIds)
      await mutateGroups()
      setActiveGroupId(id)
      setShowCreate(false)
      setGroupName('')
      setDescription('')
      setSelectedIds([])
      setQuery('')
      setPeople([])
    } catch {
      setNotice('Grup belum dapat dibuat. Periksa nama dan pilih minimal satu anggota.')
    } finally {
      setBusy(false)
    }
  }

  async function submitMessage(event?: FormEvent) {
    event?.preventDefault()
    const text = draft.trim()
    const file = pendingFile
    if ((!text && !file) || !activeGroup || busy) return
    setBusy(true)
    setDraft('')
    setPendingFile(null)
    try {
      const uploaded = file ? await uploadAttachment(file) : null
      await sendGroupMessage(activeGroup.id, text, uploaded?.id)
      if (fileRef.current) fileRef.current.value = ''
      await mutateMessages()
      await mutateGroups()
      setNotice('')
    } catch {
      setDraft(text)
      setPendingFile(file)
      setNotice('Pesan grup belum terkirim. Periksa lampiran dan coba lagi.')
    } finally {
      setBusy(false)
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

  return (
    <main className={`chat-app groups-app ${activeGroupId ? 'has-active-chat' : ''}`}>
      <AppRail />

      <section className="inbox-panel" aria-label="Grup percakapan">
        <header className="inbox-header">
          <div className="inbox-heading"><div><span className="section-kicker">RUANG BERSAMA</span><h1>Grup<span className="heading-period">.</span></h1></div><button className="new-chat-button" aria-label="Buat grup baru" onClick={() => { setShowCreate((value) => !value); setNotice('') }}><Plus size={19} /></button></div>
          <nav className="section-nav" aria-label="Ruang HaloChat"><Link href="/"><MessageCircle size={14} />Obrolan</Link><Link className="section-nav-active" href="/groups" aria-current="page"><Users size={14} />Grup</Link><Link href="/community"><Globe2 size={14} />Komunitas</Link></nav>
          <p className="groups-count">{groups.length} grup · obrolan yang lebih ramai</p>
        </header>
        <div className="conversation-list">
          {showCreate ? <form className="group-create-form" onSubmit={(event) => void submitGroup(event)}>
            <div className="create-form-top"><strong>Grup baru</strong><button type="button" className="clear-search" aria-label="Tutup formulir" onClick={() => setShowCreate(false)}><X size={16} /></button></div>
            <label className="form-field"><span>Nama grup</span><input required minLength={2} maxLength={60} value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Misalnya: Tim akhir pekan" /></label>
            <label className="form-field"><span>Deskripsi</span><input maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Tentang grup ini" /></label>
            <label className="search-box"><Search size={15} /><input value={query} onChange={(event) => void findPeople(event.target.value)} placeholder="Cari anggota" /></label>
            <div className="invite-list">{people.map((person) => <button key={person.id} type="button" className={`invite-person ${selectedIds.includes(person.id) ? 'invite-selected' : ''}`} onClick={() => setSelectedIds((items) => items.includes(person.id) ? items.filter((id) => id !== person.id) : [...items, person.id])}><span className="avatar avatar-small">{initials(person.name)}</span><span><strong>{person.name}</strong><small>Anggota HaloChat</small></span><span className="invite-check">{selectedIds.includes(person.id) ? 'Dipilih' : '+'}</span></button>)}</div>
            {selectedIds.length > 0 && <p className="selected-count">{selectedIds.length} anggota dipilih</p>}
            {notice && <p className="inline-notice" role="status">{notice}</p>}
            <button className="auth-submit" disabled={busy || selectedIds.length === 0}>{busy ? 'Membuat grup…' : 'Buat grup'}</button>
          </form> : groups.length ? groups.map((group) => <button key={group.id} className={`conversation-row ${activeGroupId === group.id ? 'conversation-selected' : ''}`} onClick={() => { setActiveGroupId(group.id); setNotice('') }}><span className="group-avatar"><Users size={18} /></span><span className="conversation-copy"><span className="conversation-top"><strong>{group.name}</strong><time>{group.memberCount}</time></span><span className="conversation-bottom"><span>{group.description || `${group.memberCount} anggota`}</span></span></span></button>) : <div className="inbox-empty"><span className="empty-icon"><Users size={21} /></span><strong>Belum ada grup</strong><p>Buat ruang bersama dan undang teman-temanmu.</p><button className="welcome-cta" onClick={() => setShowCreate(true)}>Buat grup <Plus size={16} /></button></div>}
        </div>
        <footer className="profile-strip"><span className="avatar avatar-small">{initials(user.name)}</span><span className="profile-copy"><strong>{user.name}</strong><small>{user.email}</small></span><span className="profile-menu"><Users size={17} /></span></footer>
      </section>

      <section className="chat-panel" aria-label={activeGroup ? `Grup ${activeGroup.name}` : 'Ruang grup'}>
        {activeGroup ? <>
          <header className="chat-header"><button className="mobile-back" aria-label="Kembali ke daftar grup" onClick={() => setActiveGroupId('')}><ArrowLeft size={19} /></button><span className="group-avatar"><Users size={18} /></span><div className="chat-contact"><h2>{activeGroup.name}{activeGroupMuted && <VolumeX size={14} style={{ marginLeft: 6, verticalAlign: '-2px', opacity: .65 }} />}</h2><span>{activeGroup.memberCount} anggota · {activeGroup.description || 'Ruang obrolan bersama'}</span></div><div className="chat-header-actions"><button className="icon-button" aria-label={activeGroupMuted ? 'Aktifkan notifikasi grup' : 'Mode silent grup'} title={activeGroupMuted ? 'Aktifkan notifikasi grup' : 'Mode silent grup'} onClick={async () => { const res = await toggleMuteThread('group', activeGroup.id); await mutateMutedGroups(); setNotice(res.muted ? 'Grup disenyapkan.' : 'Notifikasi grup diaktifkan.') }}>{activeGroupMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button></div></header><AdBanner placement="group" />
          <div className="message-area" aria-live="polite"><div className="conversation-intro"><span className="group-avatar group-avatar-large"><Users size={21} /></span><strong>{activeGroup.name}</strong><span>{activeGroup.memberCount} anggota</span><p>Awal dari obrolan bersama yang menyenangkan.</p></div>
            {messages.map((message) => <div key={message.id} className={`message-group-row ${message.senderId === user.id ? 'message-mine' : ''}`}><div className="group-sender-name">{message.senderId === user.id ? 'Kamu' : message.senderName}</div><div className={`message-bubble ${message.senderId === user.id ? 'bubble-mine' : 'bubble-theirs'}`}><p>{message.body}</p>{message.attachment && <a className="message-attachment" href={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} target="_blank" rel="noreferrer">{message.attachment.contentType.startsWith('image/') ? <img src={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} alt={message.attachment.filename} /> : <span className="file-attachment">PDF · {message.attachment.filename}</span>}</a>}<span className="message-meta"><time>{timeLabel(message.createdAt)}</time>{message.senderId === user.id && <CheckCheck size={14} aria-label={message.readAt ? 'Dibaca' : 'Terkirim'} />}</span></div></div>)}<div ref={bottomRef} /></div>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          <form className="composer" onSubmit={(event) => void submitMessage(event)}><input ref={fileRef} className="file-input-hidden" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Pilih lampiran" onChange={(event) => setPendingFile(event.target.files?.[0] ?? null)} /><button type="button" className="composer-tool" aria-label="Lampirkan file" onClick={() => fileRef.current?.click()}><Paperclip size={19} /></button><textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleKey} rows={1} maxLength={4000} aria-label="Tulis pesan grup" placeholder={pendingFile ? `Lampiran: ${pendingFile.name}` : 'Tulis pesan grup…'} /><button type="submit" className="send-button" aria-label="Kirim pesan grup" disabled={(!draft.trim() && !pendingFile) || busy}><Send size={17} /></button></form>
          <p className="composer-note">Enter untuk mengirim <span>·</span> Shift + Enter untuk baris baru</p>
        </> : <div className="welcome-panel"><div className="welcome-art"><span className="welcome-icon"><Users size={31} /></span></div><span className="section-kicker">OBROLAN BARENG</span><h2>Lebih ramai,<br />lebih <em>seru.</em></h2><p>Pilih grup yang sudah ada atau buat ruang baru bersama teman-temanmu.</p></div>}
      </section>
    </main>
  )
}
