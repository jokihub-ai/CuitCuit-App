'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import useSWR from 'swr'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, CheckCheck, CircleHelp, LogOut, MessageCircle, MoreHorizontal,
  Paperclip, Plus, Search, Send, Smile, Users, X,
} from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import {
  getInboxData, getMessages, searchPeople, sendMessage, startConversation,
  type ChatMessage, type InboxChat,
} from '@/app/actions/chat'

type HaloChatProps = {
  user: { id: string; name: string; email: string }
  initialConversations: InboxChat[]
}
type Person = { id: string; name: string; email: string; image: string | null }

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
  const [activeId, setActiveId] = useState(initialConversations[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [searching, setSearching] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const searchSequence = useRef(0)
  const bottomRef = useRef<HTMLDivElement>(null)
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
    if (!value || !activeChat || sending) return
    setSending(true)
    setDraft('')
    setNotice('')
    try {
      const sent = await sendMessage(activeChat.id, value)
      await mutateMessages((current = []) => [...current, sent], false)
      await mutateChats()
    } catch {
      setDraft(value)
      setNotice('Pesan belum terkirim. Coba lagi.')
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
      <aside className="app-rail" aria-label="Navigasi utama">
        <a className="rail-brand" href="/" aria-label="HaloChat beranda"><MessageCircle size={21} strokeWidth={2.4} /></a>
        <div className="rail-actions">
          <button className="rail-button rail-active" aria-label="Pesan"><MessageCircle size={19} /><span className="rail-indicator" /></button>
          <button className="rail-button" aria-label="Kontak" onClick={() => document.getElementById('people-search')?.focus()}><Users size={19} /></button>
          <button className="rail-button" aria-label="Bantuan" onClick={() => setNotice('Cari nama atau email untuk memulai percakapan baru.')}><CircleHelp size={19} /></button>
        </div>
        <div className="rail-bottom">
          <button className="rail-button" aria-label="Keluar" onClick={signOut}><LogOut size={18} /></button>
          <Avatar name={user.name} small />
        </div>
      </aside>

      <section className="inbox-panel" aria-label="Daftar percakapan">
        <header className="inbox-header">
          <div className="inbox-heading">
            <div>
              <span className="section-kicker">RUANG OBROLAN</span>
              <h1>Pesan<span className="heading-period">.</span></h1>
            </div>
            <button className="new-chat-button" aria-label="Mulai pesan baru" onClick={() => document.getElementById('people-search')?.focus()}><Plus size={19} /></button>
          </div>
          <label className="search-box" htmlFor="people-search">
            <Search size={17} aria-hidden="true" />
            <input id="people-search" type="search" value={query} onChange={(event) => void handleSearch(event.target.value)} placeholder="Cari orang atau mulai chat" autoComplete="off" />
            {query && <button type="button" className="clear-search" onClick={() => void handleSearch('')} aria-label="Hapus pencarian"><X size={15} /></button>}
          </label>
          <div className="inbox-tabs"><span className="tab-current">Semua <span>{chats.length}</span></span><span className="tab-label">Belum dibaca</span></div>
        </header>

        <div className="conversation-list">
          {searchingDirectory ? (
            <div className="directory-results">
              <p className="list-caption">TEMUKAN ORANG</p>
              {searching && <p className="search-hint">Sedang mencari…</p>}
              {!searching && people.length === 0 && <p className="search-hint">Belum ada orang yang cocok.</p>}
              {people.map((person) => <button key={person.id} className="person-result" onClick={() => void openPerson(person)}><Avatar name={person.name} image={person.image} /><span className="person-copy"><strong>{person.name}</strong><small>{person.email}</small></span><Plus size={17} /></button>)}
            </div>
          ) : chats.length ? chats.map((chat) => (
            <button key={chat.id} className={`conversation-row ${activeId === chat.id ? 'conversation-selected' : ''}`} onClick={() => { setActiveId(chat.id); setNotice('') }}>
              <Avatar name={chat.peerName} image={chat.peerImage} online={activeId === chat.id} />
              <span className="conversation-copy"><span className="conversation-top"><strong>{chat.peerName}</strong><time>{chat.lastMessage ? formatTime(chat.lastMessage.createdAt) : ''}</time></span><span className="conversation-bottom"><span>{chat.lastMessage?.body ?? 'Mulai percakapan baru'}</span>{chat.lastMessage?.senderId === user.id && <CheckCheck size={15} className="message-status" aria-label="Pesan terkirim" />}</span></span>
            </button>
          )) : (
            <div className="inbox-empty"><span className="empty-icon"><MessageCircle size={21} /></span><strong>Masih sepi di sini</strong><p>Cari nama teman di atas untuk memulai percakapan pertamamu.</p></div>
          )}
        </div>

        <footer className="profile-strip"><Avatar name={user.name} small /><span className="profile-copy"><strong>{user.name}</strong><small>{user.email}</small></span><button className="profile-menu" onClick={signOut} aria-label="Keluar dari akun"><MoreHorizontal size={18} /></button></footer>
      </section>

      <section className="chat-panel" aria-label={activeChat ? `Percakapan dengan ${activeChat.peerName}` : 'Ruang percakapan'}>
        {activeChat ? <>
          <header className="chat-header">
            <button className="mobile-back" aria-label="Kembali ke daftar pesan" onClick={() => setActiveId('')}><ArrowLeft size={19} /></button>
            <Avatar name={activeChat.peerName} image={activeChat.peerImage} online />
            <div className="chat-contact"><h2>{activeChat.peerName}</h2><span><i className="status-dot" /> tersedia untuk ngobrol</span></div>
            <div className="chat-header-actions"><button className="icon-button" aria-label="Opsi percakapan" onClick={() => setNotice('Percakapan pribadi antara kamu dan ' + activeChat.peerName)}><MoreHorizontal size={20} /></button></div>
          </header>
          <div className="message-area" aria-live="polite">
            <div className="conversation-intro"><Avatar name={activeChat.peerName} image={activeChat.peerImage} /><strong>{activeChat.peerName}</strong><span>{activeChat.peerEmail}</span><p>Awal dari obrolan yang menyenangkan.</p></div>
            {messagesLoading && messages.length === 0 && <p className="loading-messages">Memuat pesan…</p>}
            {messages.map((message, index) => {
              const mine = message.senderId === user.id
              const prior = messages[index - 1]
              const showDate = !prior || new Date(prior.createdAt).toDateString() !== new Date(message.createdAt).toDateString()
              return <div key={message.id} className="message-group">{showDate && <div className="date-divider"><span>{formatDay(message.createdAt)}</span></div>}<div className={`message-line ${mine ? 'message-mine' : ''}`}>{!mine && <Avatar name={activeChat.peerName} image={activeChat.peerImage} small />}<div className={`message-bubble ${mine ? 'bubble-mine' : 'bubble-theirs'}`}><p>{message.body}</p><span className="message-meta"><time>{formatTime(message.createdAt)}</time>{mine && <CheckCheck size={14} aria-label={message.readAt ? 'Dibaca' : 'Terkirim'} />}</span></div></div></div>
            })}
            <div ref={bottomRef} />
          </div>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          <form className="composer" onSubmit={(event) => void submitMessage(event)}>
            <div className="composer-tools"><button type="button" className="composer-tool" aria-label="Lampirkan file" onClick={() => setNotice('Lampiran file belum tersedia.')}><Paperclip size={19} /></button><button type="button" className="composer-tool" aria-label="Emoji" onClick={() => setDraft((value) => `${value}🙂`)}><Smile size={19} /></button></div>
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKey} rows={1} maxLength={4000} aria-label="Tulis pesan" placeholder="Tulis pesan…" />
            <button type="submit" className="send-button" aria-label="Kirim pesan" disabled={!draft.trim() || sending}><Send size={17} /></button>
          </form>
          <p className="composer-note">Enter untuk mengirim <span>·</span> Shift + Enter untuk baris baru</p>
        </> : <div className="welcome-panel"><div className="welcome-art"><span className="welcome-orbit orbit-one" /><span className="welcome-orbit orbit-two" /><span className="welcome-icon"><MessageCircle size={31} strokeWidth={1.8} /></span><span className="welcome-spark spark-one" /><span className="welcome-spark spark-two" /></div><span className="section-kicker">HALO, {user.name.split(' ')[0].toUpperCase()}</span><h2>Obrolan baik<br />dimulai dari <em>halo.</em></h2><p>Pilih percakapan di samping atau cari seseorang untuk memulai cerita baru.</p><button className="welcome-cta" onClick={() => document.getElementById('people-search')?.focus()}>Mulai obrolan <Plus size={16} /></button></div>}
      </section>
    </main>
  )
}
