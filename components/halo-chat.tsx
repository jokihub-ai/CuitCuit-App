'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, CheckCheck, CircleHelp, Globe2, LogOut, MessageCircle, MoreHorizontal,
  Gift, Mail, Paperclip, Phone, Plus, Search, Send, Smile, Users, Video, Volume2, VolumeX, X,
} from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { AppRail } from '@/components/app-rail'
import { AdBanner } from '@/components/ad-banner'
import { useActiveCall } from '@/components/active-call-provider'
import { GiftModal } from '@/components/gift-modal'
import { PublicProfileModal } from '@/components/public-profile-modal'
import { EmojiPickerButton } from '@/components/emoji-picker'
import { VoiceRecordButton } from '@/components/voice-record-button'
import { getMutedIds, toggleMuteThread } from '@/app/actions/features'
import { uploadAttachment } from '@/lib/upload-client'
import {
  getInboxData, getMessages, searchPeople, sendMessage, startConversation,
  type ChatMessage, type InboxChat,
} from '@/app/actions/chat'

type HaloChatProps = {
  user: { id: string; name: string; email: string; image?: string | null }
  initialConversations: InboxChat[]
}
type Person = { id: string; name: string; image: string | null }

function isValidEmailQuery(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim())
}

function extractPhoneQuery(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.includes('@')) return null
  const cleaned = trimmed.replace(/[^\d+]/g, '')
  const digits = cleaned.replace(/\D/g, '')
  return digits.length >= 6 ? cleaned : null
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
}

function formatTime(date: Date | string) {
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(date))
}

function formatDay(date: Date | string) {
  const today = new Date()
  const value = new Date(date)
  if (today.toDateString() === value.toDateString()) return 'Hari ini'
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long' }).format(value)
}

function Avatar({ name, image, online = false, small = false }: { name: string; image?: string | null; online?: boolean; small?: boolean }) {
  return (
    <span className={`avatar ${small ? 'avatar-small' : ''}`} aria-label={name}>
      {image ? <img src={image} alt="" /> : initials(name)}
      {online && <span className="online-dot" aria-hidden="true" />}
    </span>
  )
}

export function HaloChat({ user, initialConversations }: HaloChatProps) {
  const router = useRouter()
  const [activeId, setActiveId] = useState('')
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [searching, setSearching] = useState(false)
  const [draft, setDraft] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const { startSingleCall } = useActiveCall()
  const [showGiftModal, setShowGiftModal] = useState(false)
  const [profileUserId, setProfileUserId] = useState<string | null>(null)
  const { data: mutedIds = [], mutate: mutateMuted } = useSWR<string[]>('muted-conversations', () => getMutedIds('conversation'))
  const activeMuted = Boolean(activeId && mutedIds.includes(activeId))
  const searchSequence = useRef(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { data: chats = initialConversations, mutate: mutateChats } = useSWR<InboxChat[]>('halo-inbox', getInboxData, {
    fallbackData: initialConversations,
    refreshInterval: 5000,
    revalidateOnFocus: true,
  })
  const activeChat = chats.find((chat) => chat.id === activeId) ?? null
  const { data: messages = [], mutate: mutateMessages, isLoading: messagesLoading } = useSWR<ChatMessage[]>(
    activeId ? ['halo-messages', activeId] : null,
    ([, conversationId]) => getMessages(conversationId as string),
    { refreshInterval: 3000, revalidateOnFocus: true },
  )

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 761px)').matches &&
      initialConversations[0]?.id
    ) {
      setActiveId((prev) => prev || initialConversations[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, activeId])

  async function handleSearch(value: string) {
    setQuery(value)
    const sequence = ++searchSequence.current
    if (value.trim().length < 2) {
      setPeople([])
      setSearching(false)
      return
    }
    setSearching(true)
    try {
      const results = await searchPeople(value)
      if (searchSequence.current === sequence) setPeople(results)
    } catch {
      if (searchSequence.current === sequence) setPeople([])
    } finally {
      if (searchSequence.current === sequence) setSearching(false)
    }
  }

  async function openPerson(person: Person) {
    try {
      const conversationId = await startConversation(person.id)
      await mutateChats()
      setActiveId(conversationId)
      setQuery('')
      setPeople([])
      setNotice('')
      await mutateMessages([], false)
    } catch {
      setNotice('Percakapan belum dapat dibuka. Coba lagi sebentar.')
    }
  }

  async function submitMessage(event?: FormEvent) {
    event?.preventDefault()
    const value = draft.trim()
    const file = pendingFile
    if ((!value && !file) || !activeChat || sending) return
    setSending(true)
    setDraft('')
    setPendingFile(null)
    setNotice('')
    try {
      const attachment = file ? await uploadAttachment(file) : null
      await sendMessage(activeChat.id, value, attachment?.id)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await mutateMessages()
      await mutateChats()
    } catch {
      setDraft(value)
      setPendingFile(file)
      setNotice('Pesan belum terkirim. Pastikan lampiran sesuai format dan coba lagi.')
    } finally {
      setSending(false)
    }
  }

  function handleComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      void submitMessage()
    }
  }

  async function signOut() {
    await authClient.signOut()
    router.push('/sign-in')
    router.refresh()
  }

  const searchingDirectory = query.trim().length >= 2

  return (
    <main className={`chat-app ${activeId ? 'has-active-chat' : ''}`}>
      <AppRail />

      <section className="inbox-panel" aria-label="Daftar percakapan">
        <header className="inbox-header">
          <div className="inbox-heading">
            <div>
              <span className="section-kicker">RUANG OBROLAN</span>
              <h1>Pesan<span className="heading-period">.</span></h1>
            </div>
            <button className="new-chat-button" aria-label="Mulai pesan baru" onClick={() => document.getElementById('people-search')?.focus()}><Plus size={19} /></button>
          </div>
          <nav className="section-nav" aria-label="Ruang Cuit Cuit">
            <Link className="section-nav-active" href="/" aria-current="page"><MessageCircle size={14} />Obrolan</Link>
            <Link href="/groups"><Users size={14} />Grup</Link>
            <Link href="/community"><Globe2 size={14} />Komunitas</Link>
          </nav>
          <label className="search-box" htmlFor="people-search">
            <Search size={17} aria-hidden="true" />
            <input id="people-search" type="search" value={query} onChange={(event) => void handleSearch(event.target.value)} placeholder="Cari dengan email atau nomor HP" autoComplete="off" />
            {query && <button type="button" className="clear-search" onClick={() => void handleSearch('')} aria-label="Hapus pencarian"><X size={15} /></button>}
          </label>
          <div className="inbox-tabs"><span className="tab-current">Semua <span>{chats.length}</span></span><span className="tab-label">Belum dibaca</span></div>
        </header>

        <div className="conversation-list">
          {searchingDirectory ? (
            <div className="directory-results">
              <p className="list-caption">TEMUKAN ORANG</p>
              {searching && <p className="search-hint">Sedang mencari…</p>}
              {!searching && people.length === 0 && (() => {
                const trimmed = query.trim()
                const signupUrl = typeof window !== 'undefined' ? `${window.location.origin}/sign-up` : '/sign-up'
                const inviteBody = `Halo! Saya ${user.name} mengundang Anda bergabung ke Cuit Cuit. Daftar di sini: ${signupUrl}`
                if (isValidEmailQuery(trimmed)) {
                  const mailHref = `mailto:${encodeURIComponent(trimmed)}?subject=${encodeURIComponent('Undangan Bergabung ke Cuit Cuit')}&body=${encodeURIComponent(inviteBody)}`
                  return (
                    <div className="person-result" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                      <span className="person-copy">
                        <strong>{trimmed}</strong>
                        <small>Email belum terdaftar di Cuit Cuit</small>
                      </span>
                      <a className="hc-btn-small" href={mailHref}>
                        <Mail size={14} /> Undang via Email
                      </a>
                    </div>
                  )
                }
                const phoneTarget = extractPhoneQuery(trimmed)
                if (phoneTarget) {
                  const smsHref = `sms:${phoneTarget}?body=${encodeURIComponent(inviteBody)}`
                  return (
                    <div className="person-result" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                      <span className="person-copy">
                        <strong>{phoneTarget}</strong>
                        <small>Nomor HP belum terdaftar di Cuit Cuit</small>
                      </span>
                      <a className="hc-btn-small" href={smsHref}>
                        <MessageCircle size={14} /> Undang via Pesan
                      </a>
                    </div>
                  )
                }
                return <p className="search-hint">Tidak ditemukan. Masukkan email atau nomor HP lengkap.</p>
              })()}
              {people.map((person) => <button key={person.id} className="person-result" onClick={() => void openPerson(person)}><Avatar name={person.name} image={person.image} /><span className="person-copy"><strong>{person.name}</strong><small>Anggota Cuit Cuit</small></span><Plus size={17} /></button>)}
            </div>
          ) : chats.length ? chats.map((chat) => (
            <button key={chat.id} className={`conversation-row ${activeId === chat.id ? 'conversation-selected' : ''}`} onClick={() => { setActiveId(chat.id); setNotice('') }}>
              <Avatar name={chat.peerName} image={chat.peerImage} online={activeId === chat.id} />
              <span className="conversation-copy"><span className="conversation-top"><strong>{chat.peerName}{mutedIds.includes(chat.id) && <VolumeX size={12} style={{ marginLeft: 5, verticalAlign: '-1px', opacity: .65 }} />}</strong><time>{chat.lastMessage ? formatTime(chat.lastMessage.createdAt) : ''}</time></span><span className="conversation-bottom"><span>{chat.lastMessage?.body ?? 'Mulai percakapan baru'}</span>{chat.lastMessage?.senderId === user.id && <CheckCheck size={15} className="message-status" aria-label="Pesan terkirim" />}</span></span>
            </button>
          )) : (
            <div className="inbox-empty"><span className="empty-icon"><MessageCircle size={21} /></span><strong>Masih sepi di sini</strong><p>Cari email atau nomor HP teman di atas untuk memulai percakapan pertamamu.</p></div>
          )}
        </div>

        <footer className="profile-strip"><Avatar name={user.name} image={user.image} small /><span className="profile-copy"><strong>{user.name}</strong><small>{user.email}</small></span><button className="profile-menu" onClick={signOut} aria-label="Keluar dari akun"><MoreHorizontal size={18} /></button></footer>
      </section>

      <section className="chat-panel" aria-label={activeChat ? `Percakapan dengan ${activeChat.peerName}` : 'Ruang percakapan'}>
        {activeChat ? <>
          <header className="chat-header">
            <button className="mobile-back" aria-label="Kembali ke daftar pesan" onClick={() => setActiveId('')}><ArrowLeft size={19} /></button>
            <Avatar name={activeChat.peerName} image={activeChat.peerImage} online />
            <button type="button" className="chat-contact" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0 }} title="Lihat profil publik"><h2>{activeChat.peerName}</h2><span><i className="status-dot" /> tersedia untuk ngobrol</span></button>
            <div className="chat-header-actions">
              <button className="icon-button" aria-label="Panggilan suara" title="Panggilan suara" onClick={() => { if (activeChat) startSingleCall({ peerId: activeChat.peerId, peerName: activeChat.peerName, conversationId: activeChat.id, callType: 'voice' }) }}><Phone size={18} /></button>
              <button className="icon-button" aria-label="Panggilan video" title="Panggilan video" onClick={() => { if (activeChat) startSingleCall({ peerId: activeChat.peerId, peerName: activeChat.peerName, conversationId: activeChat.id, callType: 'video' }) }}><Video size={18} /></button>
              <button className="icon-button" aria-label={activeMuted ? 'Aktifkan notifikasi' : 'Mode silent'} title={activeMuted ? 'Aktifkan notifikasi' : 'Mode silent'} onClick={async () => { const res = await toggleMuteThread('conversation', activeChat.id); await mutateMuted(); setNotice(res.muted ? 'Percakapan disenyapkan.' : 'Notifikasi percakapan diaktifkan.') }}>{activeMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
              <button type="button" className="icon-button" onClick={() => setShowGiftModal(true)} aria-label="Kirim gift" title="Kirim Gift"><Gift size={18} /></button>
            </div>
          </header>
          <AdBanner placement="personal" />
          <div className="message-area" aria-live="polite">
            <div className="conversation-intro"><Avatar name={activeChat.peerName} image={activeChat.peerImage} /><button type="button" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, font: 'inherit' }}><strong>{activeChat.peerName}</strong></button><span>Anggota Cuit Cuit</span><p>Awal dari obrolan yang menyenangkan.</p></div>
            {messagesLoading && messages.length === 0 && <p className="loading-messages">Memuat pesan…</p>}
            {messages.map((message, index) => {
              const mine = message.senderId === user.id
              const prior = messages[index - 1]
              const showDate = !prior || new Date(prior.createdAt).toDateString() !== new Date(message.createdAt).toDateString()
              return <div key={message.id} className="message-group">{showDate && <div className="date-divider"><span>{formatDay(message.createdAt)}</span></div>}<div className={`message-line ${mine ? 'message-mine' : ''}`}>{!mine && <Avatar name={activeChat.peerName} image={activeChat.peerImage} small />}<div className={`message-bubble ${mine ? 'bubble-mine' : 'bubble-theirs'}`}><p>{message.body}</p>{message.attachment && (message.attachment.contentType.startsWith('audio/') ? <audio controls preload="metadata" src={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} style={{ maxWidth: 240, width: '100%', height: 36, marginTop: 4 }} /> : <a className="message-attachment" href={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} target="_blank" rel="noreferrer">{message.attachment.contentType.startsWith('image/') ? <img src={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} alt={message.attachment.filename} /> : <span className="file-attachment">PDF · {message.attachment.filename}</span>}</a>)}<span className="message-meta"><time>{formatTime(message.createdAt)}</time>{mine && <CheckCheck size={14} aria-label={message.readAt ? 'Dibaca' : 'Terkirim'} />}</span></div></div></div>
            })}
            <div ref={bottomRef} />
          </div>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          <form className="composer" onSubmit={(event) => void submitMessage(event)}>
            <input ref={fileInputRef} className="file-input-hidden" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Pilih lampiran" onChange={(event) => setPendingFile(event.target.files?.[0] ?? null)} />
            <div className="composer-tools"><button type="button" className="composer-tool" aria-label="Lampirkan file" onClick={() => fileInputRef.current?.click()}><Paperclip size={19} /></button><EmojiPickerButton onSelect={(emoji) => setDraft((value) => `${value}${emoji}`)} /><button type="button" className="composer-tool" aria-label="Kirim Gift" title="Kirim Gift" onClick={() => setShowGiftModal(true)}><Gift size={19} /></button></div>
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKey} rows={1} maxLength={4000} aria-label="Tulis pesan" placeholder={pendingFile ? `Lampiran: ${pendingFile.name}` : 'Tulis pesan…'} />
            {pendingFile && <button type="button" className="pending-file-remove" onClick={() => { setPendingFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }} aria-label="Hapus lampiran"><X size={15} /></button>}
            <VoiceRecordButton
              disabled={sending}
              onError={(m) => setNotice(m)}
              onRecorded={async (audioFile) => {
                if (!activeChat) return
                setSending(true)
                try {
                  const uploaded = await uploadAttachment(audioFile)
                  await sendMessage(activeChat.id, '🎤 Pesan suara', uploaded.id)
                  await Promise.all([mutateMessages(), mutateChats()])
                  setNotice('')
                } catch (err) {
                  setNotice(err instanceof Error ? err.message : 'Pesan suara gagal dikirim.')
                } finally {
                  setSending(false)
                }
              }}
            />
            <button type="submit" className="send-button" aria-label="Kirim pesan" disabled={(!draft.trim() && !pendingFile) || sending}><Send size={17} /></button>
          </form>
          <p className="composer-note">Enter untuk mengirim <span>·</span> Shift + Enter untuk baris baru</p>
        </> : <div className="welcome-panel"><div className="welcome-art"><span className="welcome-orbit orbit-one" /><span className="welcome-orbit orbit-two" /><span className="welcome-icon" style={{ background: '#ffffff', overflow: 'hidden', padding: 8 }}><img src="/celoteh-logo.png" alt="Cuit Cuit" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></span><span className="welcome-spark spark-one" /><span className="welcome-spark spark-two" /></div><span className="section-kicker">HALO, {user.name.split(' ')[0].toUpperCase()}</span><h2>Obrolan baik<br />dimulai dari <em>cuit cuit.</em></h2><p>Pilih percakapan di samping atau cari seseorang untuk memulai cerita baru.</p><button className="welcome-cta" onClick={() => document.getElementById('people-search')?.focus()}>Mulai obrolan <Plus size={16} /></button></div>}
      </section>
      {showGiftModal && activeChat && (
        <GiftModal
          recipientId={activeChat.peerId}
          recipientName={activeChat.peerName}
          onClose={() => setShowGiftModal(false)}
          onSent={async ({ giftLabel, amount, note }) => {
            const giftText = `🎁 Mengirim gift ${giftLabel} sebesar Rp${amount.toLocaleString('id-ID')}${note ? ` — ${note}` : ''}`
            await sendMessage(activeChat.id, giftText)
            await Promise.all([mutateMessages(), mutateChats()])
            setNotice(`Gift ${giftLabel} berhasil dikirim ke ${activeChat.peerName}.`)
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
    </main>
  )
}
