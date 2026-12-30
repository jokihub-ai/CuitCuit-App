'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type TouchEvent } from 'react'
import useSWR from 'swr'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, Ban, Check, CheckCheck, Copy, Download, ExternalLink, FileArchive, FileCode2, FileSpreadsheet,
  FileText, Film, Gift, Image as ImageIcon, Mail, Maximize2, MessageCircle, Music,
  Paperclip, Pencil, Phone, Plus, Reply, Search, Send, Share2, Trash2, User, Video, Volume2, VolumeX, X,
} from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { AppRail } from '@/components/app-rail'
import { useActiveCall } from '@/components/active-call-provider'
import { GiftModal } from '@/components/gift-modal'
import { PublicProfileModal } from '@/components/public-profile-modal'
import { EmojiPickerButton } from '@/components/emoji-picker'
import { VoiceRecordButton } from '@/components/voice-record-button'
import { LinkPreviewCard, extractFirstUrl } from '@/components/link-preview-card'
import { getMutedIds, syncContacts, toggleMuteThread } from '@/app/actions/features'
import { uploadAttachment } from '@/lib/upload-client'
import { playBubbleSendSound } from '@/lib/sound-alerts'
import {
  ATTACHMENT_ACCEPT, MAX_ATTACHMENT_SIZE, formatFileSize, getAttachmentCategory, getAttachmentLabel,
} from '@/lib/attachment-utils'
import {
  clearConversationMessages, deleteMessage, editMessage, getBlockedUserIds, getInboxData, getMessages, searchPeople, sendMessage, startConversation, toggleBlockUser,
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

function formatTime(date: Date | string) {
  return formatRelativeTime(date)
}

function formatDay(date: Date | string) {
  const today = new Date()
  const value = new Date(date)
  if (today.toDateString() === value.toDateString()) return 'Hari ini'
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(value)
}

function parseReplyPrefix(body: string): { quoteSender: string; quoteText: string; text: string } | null {
  const match = body.match(/^↩ \[([^\]]+)\]: ([^\n]+)\n([\s\S]*)$/)
  if (!match) return null
  return { quoteSender: match[1], quoteText: match[2], text: match[3] }
}

function AttachmentIcon({ contentType, filename, size = 18 }: { contentType: string; filename: string; size?: number }) {
  const category = getAttachmentCategory(contentType, filename)
  switch (category) {
    case 'image': return <ImageIcon size={size} />
    case 'video': return <Film size={size} />
    case 'audio': return <Music size={size} />
    case 'text': return <FileCode2 size={size} />
    case 'archive': return <FileArchive size={size} />
    case 'doc': {
      const lower = filename.toLowerCase()
      return lower.endsWith('.xls') || lower.endsWith('.xlsx') || lower.endsWith('.csv')
        ? <FileSpreadsheet size={size} />
        : <FileText size={size} />
    }
    default: return <FileText size={size} />
  }
}

function Avatar({ name, image, online = false, small = false }: { name: string; image?: string | null; online?: boolean; small?: boolean }) {
  return (
    <span className={`avatar ${small ? 'avatar-small' : ''}`} aria-label={name}>
      {image ? <img src={image} alt="" /> : initials(name)}
      {online && <span className="online-dot" aria-hidden="true" />}
    </span>
  )
}

function MessageTick({
  readAt,
  peerOnline,
  size = 15,
  className = '',
}: {
  readAt?: Date | string | null
  peerOnline?: boolean
  size?: number
  className?: string
}) {
  if (readAt) {
    return (
      <CheckCheck
        size={size}
        className={`msg-tick is-read ${className}`.trim()}
        aria-label="Dibaca"
      />
    )
  }
  if (peerOnline) {
    return (
      <CheckCheck
        size={size}
        className={`msg-tick is-delivered ${className}`.trim()}
        aria-label="Terkirim (aktif, belum dibuka)"
      />
    )
  }
  return (
    <Check
      size={size}
      className={`msg-tick is-offline ${className}`.trim()}
      aria-label="Terkirim (tidak aktif)"
    />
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
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const { startSingleCall } = useActiveCall()
  const [showGiftModal, setShowGiftModal] = useState(false)
  const [profileUserId, setProfileUserId] = useState<string | null>(null)
  const [syncingContacts, setSyncingContacts] = useState(false)

  async function handleQuickContactSync() {
    if (syncingContacts) return
    const nav = navigator as Navigator & {
      contacts?: {
        select: (props: string[], opts: { multiple: boolean }) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>
      }
    }
    if (!nav.contacts?.select) {
      setNotice('Browser ini belum mendukung Contact Picker otomatis (didukung di Chrome Android). Silakan cari lewat email/nomor HP.')
      document.getElementById('people-search')?.focus()
      return
    }
    setSyncingContacts(true)
    setNotice('')
    try {
      const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: true })
      if (!picked.length) {
        setNotice('Tidak ada kontak yang dipilih.')
        return
      }
      const entries = picked.map((c) => ({
        name: c.name?.[0] ?? '',
        phone: c.tel?.[0] ?? '',
        email: c.email?.[0] ?? '',
      }))
      const res = await syncContacts(entries)
      await mutateChats()
      setNotice(`Berhasil menyinkronkan ${res.added} kontak (${res.matched} terhubung ke akun CuitCuit).`)
    } catch {
      setNotice('Sinkronisasi kontak dibatalkan atau gagal.')
    } finally {
      setSyncingContacts(false)
    }
  }
  const [actionChat, setActionChat] = useState<InboxChat | null>(null)
  const chatLongPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const chatLongPressTriggeredRef = useRef(false)
  const { data: blockedIds = [], mutate: mutateBlocked } = useSWR<string[]>('blocked-users', getBlockedUserIds)
  const [showAttachMenu, setShowAttachMenu] = useState(false)
  const [fileAccept, setFileAccept] = useState(ATTACHMENT_ACCEPT)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [actionMessageId, setActionMessageId] = useState<string | null>(null)
  const [shareMessage, setShareMessage] = useState<ChatMessage | null>(null)
  const [lightboxMessage, setLightboxMessage] = useState<ChatMessage | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sharingToId, setSharingToId] = useState<string | null>(null)
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [composerHeight, setComposerHeight] = useState<number | null>(null)
  const [dismissedPreviewUrl, setDismissedPreviewUrl] = useState<string | null>(null)
  const dragStartYRef = useRef<number | null>(null)
  const dragStartHeightRef = useRef<number>(42)

  const { data: mutedIds = [], mutate: mutateMuted } = useSWR<string[]>('muted-conversations', () => getMutedIds('conversation'))
  const activeMuted = Boolean(activeId && mutedIds.includes(activeId))
  const searchSequence = useRef(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const composerInputRef = useRef<HTMLTextAreaElement>(null)
  const attachMenuRef = useRef<HTMLDivElement>(null)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressTriggeredRef = useRef(false)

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
    if (typeof window === 'undefined') return
    const chatParam = new URLSearchParams(window.location.search).get('chat')
    if (chatParam && chats.some((c) => c.id === chatParam)) {
      setActiveId(chatParam)
    }
  }, [chats])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, activeId])

  useEffect(() => {
    if (!pendingFile || !pendingFile.type.startsWith('image/')) {
      setPendingPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(pendingFile)
    setPendingPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [pendingFile])

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (attachMenuRef.current && !attachMenuRef.current.contains(event.target as Node)) {
        setShowAttachMenu(false)
      }
    }
    if (showAttachMenu) {
      document.addEventListener('mousedown', handleOutsideClick)
      return () => document.removeEventListener('mousedown', handleOutsideClick)
    }
  }, [showAttachMenu])

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setActionMessageId(null)
        setLightboxMessage(null)
        setShareMessage(null)
        setShowAttachMenu(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  function clearLongPress() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  function handleMessageTouchStart(messageId: string, _event: TouchEvent) {
    longPressTriggeredRef.current = false
    clearLongPress()
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true
      setActionMessageId(messageId)
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(20)
      }
    }, 450)
  }

  function handleMessageTouchEnd() {
    clearLongPress()
  }

  function clearChatLongPress() {
    if (chatLongPressTimerRef.current) {
      clearTimeout(chatLongPressTimerRef.current)
      chatLongPressTimerRef.current = null
    }
  }

  function handleChatTouchStart(chat: InboxChat) {
    chatLongPressTriggeredRef.current = false
    clearChatLongPress()
    chatLongPressTimerRef.current = setTimeout(() => {
      chatLongPressTriggeredRef.current = true
      setActionChat(chat)
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(20)
      }
    }, 450)
  }

  function handleChatTouchEnd() {
    clearChatLongPress()
  }

  function pickFileType(accept: string) {
    setFileAccept(accept)
    setShowAttachMenu(false)
    if (fileInputRef.current) {
      fileInputRef.current.accept = accept
      fileInputRef.current.value = ''
      fileInputRef.current.click()
    }
  }

  function handleFileChosen(file: File | null) {
    if (!file) {
      setPendingFile(null)
      return
    }
    if (file.size > MAX_ATTACHMENT_SIZE) {
      setNotice('Ukuran file maksimal 50 MB.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setNotice('')
    setPendingFile(file)
  }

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
      setReplyTo(null)
      setActionMessageId(null)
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
    const currentReply = replyTo
    setSending(true)
    setDraft('')
    setPendingFile(null)
    setDismissedPreviewUrl(null)
    setReplyTo(null)
    setNotice('')
    try {
      const attachment = file ? await uploadAttachment(file) : null
      let finalBody = value
      if (currentReply) {
        const senderLabel = currentReply.senderId === user.id ? user.name : activeChat.peerName
        const parsed = parseReplyPrefix(currentReply.body)
        const rawSnippet = (parsed ? parsed.text : currentReply.body).replace(/\s+/g, ' ').trim()
        const snippet = rawSnippet.length > 80 ? `${rawSnippet.slice(0, 80)}…` : rawSnippet || (currentReply.attachment?.filename ?? 'Lampiran')
        finalBody = `↩ [${senderLabel}]: ${snippet}\n${value || (attachment ? `Lampiran: ${attachment.filename}` : '')}`
      }
      await sendMessage(activeChat.id, finalBody, attachment?.id)
      playBubbleSendSound()
      if (fileInputRef.current) fileInputRef.current.value = ''
      await mutateMessages()
      await mutateChats()
    } catch (err) {
      setDraft(value)
      setPendingFile(file)
      setReplyTo(currentReply)
      setNotice(err instanceof Error ? err.message : 'Pesan belum terkirim. Pastikan lampiran sesuai format dan coba lagi.')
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

  function jumpToMessageById(targetId: string) {
    const el = document.getElementById(`msg-${targetId}`)
    if (!el) {
      setNotice('Pesan tujuan tidak ditemukan di riwayat saat ini.')
      return
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.remove('message-highlight-flash')
    void el.getBoundingClientRect()
    el.classList.add('message-highlight-flash')
    window.setTimeout(() => el.classList.remove('message-highlight-flash'), 1700)
  }

  function findQuotedMessageId(quoteSender: string, quoteText: string, beforeIndex: number): string | null {
    const cleanQuote = quoteText.replace(/…$/, '').trim().toLowerCase()
    for (let i = beforeIndex - 1; i >= 0; i--) {
      const m = messages[i]
      const parsed = parseReplyPrefix(m.body)
      const plain = (parsed ? parsed.text : m.body).replace(/\s+/g, ' ').trim().toLowerCase()
      const fileLabel = (m.attachment?.filename ? `lampiran: ${m.attachment.filename}` : '').toLowerCase()
      if (
        (cleanQuote && (plain.startsWith(cleanQuote) || plain.includes(cleanQuote) || fileLabel.includes(cleanQuote))) ||
        (quoteSender && m.attachment && cleanQuote === m.attachment.filename.toLowerCase())
      ) {
        return m.id
      }
    }
    return null
  }

  function handleReplyAction(message: ChatMessage) {
    setReplyTo(message)
    setActionMessageId(null)
    setLightboxMessage(null)
    composerInputRef.current?.focus()
  }

  async function handleCopyAction(message: ChatMessage) {
    const parsed = parseReplyPrefix(message.body)
    const plainText = parsed ? parsed.text : message.body
    try {
      if (message.attachment && message.attachment.contentType.startsWith('image/') && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const res = await fetch(`/api/file?id=${encodeURIComponent(message.attachment.id)}`)
        if (res.ok) {
          const blob = await res.blob()
          const item = new ClipboardItem({ [blob.type || 'image/png']: blob })
          await navigator.clipboard.write([item])
          setCopiedId(message.id)
          setNotice('Gambar disalin ke clipboard.')
          setTimeout(() => setCopiedId((prev) => (prev === message.id ? null : prev)), 1500)
          return
        }
      }
      const fallbackText = message.attachment
        ? `${plainText ? `${plainText}\n` : ''}${window.location.origin}/api/file?id=${encodeURIComponent(message.attachment.id)}`
        : plainText
      await navigator.clipboard.writeText(fallbackText)
      setCopiedId(message.id)
      setNotice(message.attachment ? 'Tautan lampiran disalin.' : 'Pesan disalin.')
      setTimeout(() => setCopiedId((prev) => (prev === message.id ? null : prev)), 1500)
    } catch {
      setNotice('Tidak dapat menyalin ke clipboard.')
    }
  }

  async function handleNativeShare(message: ChatMessage) {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopyAction(message)
      return
    }
    const parsed = parseReplyPrefix(message.body)
    const plainText = parsed ? parsed.text : message.body
    const url = message.attachment
      ? `${window.location.origin}/api/file?id=${encodeURIComponent(message.attachment.id)}`
      : undefined
    try {
      await navigator.share({
        title: message.attachment?.filename || 'Pesan CuitCuit',
        text: plainText,
        url,
      })
    } catch {
      // User cancelled share sheet
    }
  }

  async function handleForwardToChat(targetChat: InboxChat) {
    if (!shareMessage || sharingToId) return
    setSharingToId(targetChat.id)
    try {
      const parsed = parseReplyPrefix(shareMessage.body)
      const cleanText = parsed ? parsed.text : shareMessage.body
      await sendMessage(targetChat.id, cleanText, shareMessage.attachment?.id)
      await mutateChats()
      if (targetChat.id === activeId) await mutateMessages()
      setNotice(`Dibagikan ke ${targetChat.peerName}.`)
      setShareMessage(null)
      setActionMessageId(null)
    } catch {
      setNotice('Gagal membagikan pesan. Coba lagi.')
    } finally {
      setSharingToId(null)
    }
  }

  async function handleSaveEdit() {
    if (!editingMessageId || !editDraft.trim()) return
    try {
      await editMessage(editingMessageId, editDraft.trim())
      setEditingMessageId(null)
      setEditDraft('')
      setActionMessageId(null)
      await Promise.all([mutateMessages(), mutateChats()])
      setNotice('Pesan diperbarui.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengedit pesan.')
    }
  }

  async function handleDeleteSingleMessage(message: ChatMessage) {
    if (!window.confirm('Hapus pesan ini?')) return
    try {
      await deleteMessage(message.id)
      setActionMessageId(null)
      setLightboxMessage(null)
      await Promise.all([mutateMessages(), mutateChats()])
      setNotice('Pesan dihapus.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menghapus pesan.')
    }
  }

  async function handleClearAllMessages() {
    if (!activeChat) return
    if (!window.confirm(`Hapus riwayat pesan (hanya untuk saya) dengan ${activeChat.peerName}?`)) return
    try {
      await clearConversationMessages(activeChat.id)
      await Promise.all([mutateMessages(), mutateChats()])
      setNotice('Semua riwayat pesan telah dihapus.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menghapus riwayat pesan.')
    }
  }

  async function signOut() {
    await authClient.signOut()
    router.push('/sign-in')
    router.refresh()
  }

  const searchingDirectory = query.trim().length >= 2

  function startComposerResize(clientY: number) {
    dragStartYRef.current = clientY
    dragStartHeightRef.current = composerInputRef.current?.getBoundingClientRect().height ?? 42
    const onMove = (event: PointerEvent) => {
      if (dragStartYRef.current === null) return
      const delta = dragStartYRef.current - event.clientY
      const maxH = Math.min(Math.round(window.innerHeight * 0.55), 420)
      const next = Math.max(36, Math.min(maxH, Math.round(dragStartHeightRef.current + delta)))
      setComposerHeight(next)
    }
    const onUp = () => {
      dragStartYRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const renderMessageActionIcons = (message: ChatMessage, compact = false) => {
    const isImage = Boolean(message.attachment?.contentType.startsWith('image/'))
    return (
      <div
        className={`message-icon-actions ${compact ? 'is-compact' : ''}`}
        role="toolbar"
        aria-label="Aksi pesan"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="msg-icon-btn"
          title="Balas"
          aria-label="Balas"
          onClick={() => handleReplyAction(message)}
        >
          <Reply size={16} />
        </button>
        <button
          type="button"
          className="msg-icon-btn"
          title="Salin"
          aria-label="Salin"
          onClick={() => void handleCopyAction(message)}
        >
          {copiedId === message.id ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button
          type="button"
          className="msg-icon-btn"
          title="Bagikan ke orang lain"
          aria-label="Bagikan ke orang lain"
          onClick={() => { setShareMessage(message); setActionMessageId(null) }}
        >
          <Share2 size={16} />
        </button>
        {message.attachment && (
          <a
            className="msg-icon-btn"
            href={`/api/file?id=${encodeURIComponent(message.attachment.id)}&download=1`}
            download={message.attachment.filename}
            title="Unduh"
            aria-label="Unduh"
          >
            <Download size={16} />
          </a>
        )}
        {isImage && compact && (
          <button
            type="button"
            className="msg-icon-btn"
            title="Lihat penuh"
            aria-label="Lihat penuh"
            onClick={() => { setLightboxMessage(message); setActionMessageId(null) }}
          >
            <Maximize2 size={16} />
          </button>
        )}
        {message.attachment && !isImage && (
          <a
            className="msg-icon-btn"
            href={`/api/file?id=${encodeURIComponent(message.attachment.id)}`}
            target="_blank"
            rel="noreferrer"
            title="Buka file"
            aria-label="Buka file"
            onClick={() => setActionMessageId(null)}
          >
            <ExternalLink size={16} />
          </a>
        )}
        {message.senderId === user.id && (
          <button
            type="button"
            className="msg-icon-btn"
            title="Edit pesan"
            aria-label="Edit pesan"
            onClick={() => {
              const parsed = parseReplyPrefix(message.body)
              setEditingMessageId(message.id)
              setEditDraft(parsed ? parsed.text : message.body)
            }}
          >
            <Pencil size={16} />
          </button>
        )}
        {message.senderId === user.id && (
          <button
            type="button"
            className="msg-icon-btn is-danger"
            title="Hapus pesan"
            aria-label="Hapus pesan"
            onClick={() => void handleDeleteSingleMessage(message)}
          >
            <Trash2 size={16} />
          </button>
        )}
        <button
          type="button"
          className="msg-icon-btn"
          title="Tutup"
          aria-label="Tutup"
          onClick={() => { setActionMessageId(null); setEditingMessageId(null); if (!compact) setLightboxMessage(null) }}
        >
          <X size={16} />
        </button>
      </div>
    )
  }

  return (
    <main className={`chat-app ${activeId ? 'has-active-chat' : ''}`} onClick={() => setActionMessageId(null)}>
      <AppRail />

      <section className="inbox-panel" aria-label="Daftar percakapan">
        <header className="inbox-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label className="search-box" htmlFor="people-search" style={{ flex: 1, minWidth: 0 }}>
              <Search size={17} aria-hidden="true" />
              <input id="people-search" type="search" value={query} onChange={(event) => void handleSearch(event.target.value)} placeholder="Cari dengan email atau nomor HP" autoComplete="off" />
              {query && <button type="button" className="clear-search" onClick={() => void handleSearch('')} aria-label="Hapus pencarian"><X size={15} /></button>}
            </label>
            <button type="button" className="new-chat-button" style={{ flexShrink: 0 }} disabled={syncingContacts} aria-label="Sinkron kontak" title="Sinkron kontak ponsel" onClick={() => void handleQuickContactSync()}><Plus size={19} /></button>
          </div>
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
                const inviteBody = `Halo! Saya ${user.name} mengundang Anda bergabung ke CuitCuit. Daftar di sini: ${signupUrl}`
                if (isValidEmailQuery(trimmed)) {
                  const mailHref = `mailto:${encodeURIComponent(trimmed)}?subject=${encodeURIComponent('Undangan Bergabung ke CuitCuit')}&body=${encodeURIComponent(inviteBody)}`
                  return (
                    <div className="person-result" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                      <span className="person-copy">
                        <strong>{trimmed}</strong>
                        <small>Email belum terdaftar di CuitCuit</small>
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
                        <small>Nomor HP belum terdaftar di CuitCuit</small>
                      </span>
                      <a className="hc-btn-small" href={smsHref}>
                        <MessageCircle size={14} /> Undang via Pesan
                      </a>
                    </div>
                  )
                }
                return <p className="search-hint">Tidak ditemukan. Masukkan email atau nomor HP lengkap.</p>
              })()}
              {people.map((person) => <button key={person.id} className="person-result" onClick={() => void openPerson(person)}><Avatar name={person.name} image={person.image} /><span className="person-copy"><strong>{person.name}</strong><small>Anggota CuitCuit</small></span><Plus size={17} /></button>)}
            </div>
          ) : chats.length ? chats.map((chat) => (
            <button
              key={chat.id}
              type="button"
              className={`conversation-row ${activeId === chat.id ? 'conversation-selected' : ''}`}
              onClick={() => {
                if (chatLongPressTriggeredRef.current) {
                  chatLongPressTriggeredRef.current = false
                  return
                }
                setActiveId(chat.id)
                setNotice('')
                setReplyTo(null)
                setActionMessageId(null)
              }}
              onTouchStart={() => handleChatTouchStart(chat)}
              onTouchEnd={handleChatTouchEnd}
              onTouchMove={clearChatLongPress}
              onTouchCancel={clearChatLongPress}
              onContextMenu={(e) => {
                e.preventDefault()
                setActionChat(chat)
              }}
            >
              <span
                role="button"
                tabIndex={0}
                title={`Lihat profil publik ${chat.peerName}`}
                aria-label={`Lihat profil publik ${chat.peerName}`}
                style={{ cursor: 'pointer', flexShrink: 0, display: 'inline-flex' }}
                onClick={(e) => { e.stopPropagation(); setProfileUserId(chat.peerId) }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    setProfileUserId(chat.peerId)
                  }
                }}
              >
                <Avatar name={chat.peerName} image={chat.peerImage} online={chat.peerOnline} />
              </span>
              <span className="conversation-copy"><span className="conversation-top"><strong>{chat.peerName}{mutedIds.includes(chat.id) && <VolumeX size={12} style={{ marginLeft: 5, verticalAlign: '-1px', opacity: .65 }} />}{blockedIds.includes(chat.peerId) && <Ban size={12} style={{ marginLeft: 5, verticalAlign: '-1px', color: '#dc2626' }} />}</strong><time>{chat.lastMessage ? formatTime(chat.lastMessage.createdAt) : ''}</time></span><span className="conversation-bottom"><span>{chat.lastMessage?.body ?? 'Mulai percakapan baru'}</span>{chat.lastMessage?.senderId === user.id && <MessageTick readAt={chat.lastMessage.readAt} peerOnline={chat.peerOnline} size={15} className="message-status" />}</span></span>
            </button>
          )) : (
            <div className="inbox-empty"><span className="empty-icon"><MessageCircle size={21} /></span><strong>Masih sepi di sini</strong><p>Cari email atau nomor HP teman di atas untuk memulai percakapan pertamamu.</p></div>
          )}
        </div>

      </section>

      <section className="chat-panel" aria-label={activeChat ? `Percakapan dengan ${activeChat.peerName}` : 'Ruang percakapan'}>
        {activeChat ? <>
          <header className="chat-header">
            <button className="mobile-back" aria-label="Kembali ke daftar pesan" onClick={() => setActiveId('')}><ArrowLeft size={19} /></button>
            <button type="button" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, display: 'inline-flex', flexShrink: 0 }} aria-label={`Lihat profil publik ${activeChat.peerName}`} title="Lihat profil publik">
              <Avatar name={activeChat.peerName} image={activeChat.peerImage} online={activeChat.peerOnline} />
            </button>
            <button type="button" className="chat-contact" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0 }} title="Lihat profil publik"><h2>{activeChat.peerName}</h2><span><i className={`status-dot ${activeChat.peerOnline ? '' : 'is-offline'}`} /> {activeChat.peerOnline ? 'sedang aktif' : 'tidak aktif'}</span></button>
            <div className="chat-header-actions">
              <button type="button" className="icon-button" aria-label="Panggilan suara" title="Panggilan suara" onClick={() => { if (activeChat) startSingleCall({ peerId: activeChat.peerId, peerName: activeChat.peerName, conversationId: activeChat.id, callType: 'voice' }) }}><Phone size={18} /></button>
              <button type="button" className="icon-button" aria-label="Panggilan video" title="Panggilan video" onClick={() => { if (activeChat) startSingleCall({ peerId: activeChat.peerId, peerName: activeChat.peerName, conversationId: activeChat.id, callType: 'video' }) }}><Video size={18} /></button>
              <button className="icon-button" aria-label={activeMuted ? 'Aktifkan notifikasi' : 'Mode silent'} title={activeMuted ? 'Aktifkan notifikasi' : 'Mode silent'} onClick={async () => { const res = await toggleMuteThread('conversation', activeChat.id); await mutateMuted(); setNotice(res.muted ? 'Percakapan disenyapkan.' : 'Notifikasi percakapan diaktifkan.') }}>{activeMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
              <button type="button" className="icon-button gift-gold-btn" onClick={() => setShowGiftModal(true)} aria-label="Kirim gift" title="Kirim Gift"><Gift size={18} /></button>
              <button type="button" className="icon-button" onClick={() => void handleClearAllMessages()} aria-label="Hapus riwayat pesan (hanya untuk saya)" title="Hapus riwayat pesan (hanya untuk saya)"><Trash2 size={17} /></button>
            </div>
          </header>
          
          <div className="message-area" aria-live="polite">
            <div className="conversation-intro"><button type="button" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, display: 'inline-flex' }} aria-label={`Lihat profil publik ${activeChat.peerName}`} title="Lihat profil publik"><Avatar name={activeChat.peerName} image={activeChat.peerImage} /></button><button type="button" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, font: 'inherit' }}><strong>{activeChat.peerName}</strong></button><span>Anggota CuitCuit</span><p>Awal dari obrolan yang menyenangkan.</p></div>
            {messagesLoading && messages.length === 0 && <p className="loading-messages">Memuat pesan…</p>}
            {messages.map((message, index) => {
              const mine = message.senderId === user.id
              const prior = messages[index - 1]
              const showDate = !prior || new Date(prior.createdAt).toDateString() !== new Date(message.createdAt).toDateString()
              const parsedReply = parseReplyPrefix(message.body)
              const displayBody = parsedReply ? parsedReply.text : message.body
              const attCategory = message.attachment
                ? getAttachmentCategory(message.attachment.contentType, message.attachment.filename)
                : null
              const isActionOpen = actionMessageId === message.id
              return (
                <div key={message.id} className="message-group">
                  {showDate && <div className="date-divider"><span>{formatDay(message.createdAt)}</span></div>}
                  <div className={`message-line ${mine ? 'message-mine' : ''}`}>
                    {!mine && <button type="button" onClick={() => setProfileUserId(activeChat.peerId)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, display: 'inline-flex', flexShrink: 0, alignSelf: 'flex-end' }} aria-label={`Lihat profil publik ${activeChat.peerName}`} title="Lihat profil publik"><Avatar name={activeChat.peerName} image={activeChat.peerImage} small /></button>}
                    <div
                      id={`msg-${message.id}`}
                      className={`message-bubble ${mine ? 'bubble-mine' : 'bubble-theirs'} ${isActionOpen ? 'bubble-selected' : ''} ${(displayBody?.trim().startsWith('🎁') || /mengirim gift/i.test(displayBody || '')) ? 'message-bubble-gift' : ''}`}
                      onTouchStart={(e) => handleMessageTouchStart(message.id, e)}
                      onTouchEnd={handleMessageTouchEnd}
                      onTouchMove={clearLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        setActionMessageId(message.id)
                      }}
                    >

                      {parsedReply && (
                        <button
                          type="button"
                          className="reply-quote-box is-clickable"
                          title="Klik untuk menuju pesan tujuan"
                          onClick={(e) => {
                            e.stopPropagation()
                            const targetId = findQuotedMessageId(parsedReply.quoteSender, parsedReply.quoteText, index)
                            if (targetId) jumpToMessageById(targetId)
                            else setNotice('Pesan tujuan tidak ditemukan di riwayat saat ini.')
                          }}
                        >
                          <strong>{parsedReply.quoteSender}</strong>
                          <span>{parsedReply.quoteText}</span>
                        </button>
                      )}
                      {message.attachment && attCategory === 'audio' && (
                        <audio controls preload="metadata" src={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} style={{ maxWidth: 240, width: '100%', height: 36, marginTop: 4 }} />
                      )}
                      {message.attachment && attCategory === 'video' && (
                        <video
                          className="message-video"
                          controls
                          preload="metadata"
                          src={`/api/file?id=${encodeURIComponent(message.attachment.id)}`}
                        />
                      )}
                      {message.attachment && attCategory === 'image' && (
                        <button
                          type="button"
                          className="message-attachment-btn"
                          aria-label={`Aksi gambar ${message.attachment.filename}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false
                              return
                            }
                            setActionMessageId((prev) => (prev === message.id ? null : message.id))
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            setActionMessageId(null)
                            setLightboxMessage(message)
                          }}
                        >
                          <img src={`/api/file?id=${encodeURIComponent(message.attachment.id)}`} alt={message.attachment.filename} />
                        </button>
                      )}
                      {message.attachment && !['image', 'video', 'audio'].includes(attCategory ?? '') && (
                        <button
                          type="button"
                          className="file-attachment-card file-attachment-btn"
                          aria-label={`Aksi file ${message.attachment.filename}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false
                              return
                            }
                            setActionMessageId((prev) => (prev === message.id ? null : message.id))
                          }}
                        >
                          <span className="file-card-icon">
                            <AttachmentIcon contentType={message.attachment.contentType} filename={message.attachment.filename} size={18} />
                          </span>
                          <span className="file-card-info">
                            <strong>{message.attachment.filename}</strong>
                            <small>{getAttachmentLabel(message.attachment.contentType, message.attachment.filename)} · {formatFileSize(message.attachment.byteSize)}</small>
                          </span>
                          <Download size={15} className="file-card-dl" aria-hidden="true" />
                        </button>
                      )}
                      {displayBody && <p>{displayBody}</p>}
                      {(() => {
                        const msgUrl = displayBody ? extractFirstUrl(displayBody) : null
                        return msgUrl ? <LinkPreviewCard url={msgUrl} compact /> : null
                      })()}
                      <span className="message-meta"><time>{formatTime(message.createdAt)}</time>{mine && <MessageTick readAt={message.readAt} peerOnline={activeChat.peerOnline} size={14} />}</span>
                    </div>
                  </div>
                </div>
              )
            })}
            <div ref={bottomRef} />
          </div>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          {replyTo && (
            <div className="reply-preview-bar">
              <div className="reply-preview-copy">
                <strong>Membalas {replyTo.senderId === user.id ? 'Diri sendiri' : activeChat.peerName}</strong>
                <span>{(parseReplyPrefix(replyTo.body)?.text ?? replyTo.body) || replyTo.attachment?.filename || 'Lampiran'}</span>
              </div>
              <button type="button" className="clear-search" onClick={() => setReplyTo(null)} aria-label="Batal membalas">
                <X size={15} />
              </button>
            </div>
          )}
          {pendingFile && (
            <div className="pending-attachment-bar">
              {pendingPreviewUrl ? (
                <img src={pendingPreviewUrl} alt={pendingFile.name} className="pending-attachment-thumb" />
              ) : (
                <span className="pending-attachment-icon">
                  <AttachmentIcon contentType={pendingFile.type} filename={pendingFile.name} size={17} />
                </span>
              )}
              <div className="pending-attachment-meta">
                <strong>{pendingFile.name}</strong>
                <small>{getAttachmentLabel(pendingFile.type, pendingFile.name)} · {formatFileSize(pendingFile.size)}</small>
              </div>
              <button
                type="button"
                className="pending-file-remove"
                onClick={() => { setPendingFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}
                aria-label="Hapus lampiran"
              >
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
              aria-orientation="horizontal"
              aria-label="Tarik untuk mengubah tinggi kolom pesan"
              title="Tarik ke atas/bawah untuk melebarkan kolom pesan"
              onPointerDown={(e) => {
                e.preventDefault()
                startComposerResize(e.clientY)
              }}
              onDoubleClick={() => setComposerHeight(null)}
            />
            <input
              ref={fileInputRef}
              className="file-input-hidden"
              type="file"
              accept={fileAccept}
              aria-label="Pilih lampiran"
              onChange={(event) => handleFileChosen(event.target.files?.[0] ?? null)}
            />
            <div className="composer-tools">
              <div className="attach-menu-wrap" ref={attachMenuRef}>
                <button
                  type="button"
                  className="composer-tool"
                  aria-label="Lampirkan file"
                  aria-expanded={showAttachMenu}
                  title="Lampirkan gambar, video, file, teks, dll"
                  onClick={(e) => { e.stopPropagation(); setShowAttachMenu((open) => !open) }}
                >
                  <Paperclip size={19} />
                </button>
                {showAttachMenu && (
                  <div className="attach-popover" role="menu" aria-label="Pilih jenis lampiran">
                    <button type="button" role="menuitem" onClick={() => pickFileType('image/jpeg,image/png,image/webp,image/gif,image/bmp,image/heic,image/heif,.heic,.heif')}>
                      <span className="attach-opt-icon is-image"><ImageIcon size={16} /></span>
                      <span>Gambar</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => pickFileType('video/mp4,video/webm,video/quicktime,video/x-matroska,video/ogg,.mov,.mkv')}>
                      <span className="attach-opt-icon is-video"><Film size={16} /></span>
                      <span>Video</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => pickFileType('audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,audio/aac,audio/flac,.m4a,.mp3')}>
                      <span className="attach-opt-icon is-audio"><Music size={16} /></span>
                      <span>Audio</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => pickFileType('.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,application/pdf')}>
                      <span className="attach-opt-icon is-doc"><FileText size={16} /></span>
                      <span>Dokumen</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => pickFileType('.txt,.csv,.md,.json,.xml,text/plain,text/csv')}>
                      <span className="attach-opt-icon is-text"><FileCode2 size={16} /></span>
                      <span>File Teks</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => pickFileType(ATTACHMENT_ACCEPT)}>
                      <span className="attach-opt-icon is-file"><FileArchive size={16} /></span>
                      <span>File / Arsip</span>
                    </button>
                  </div>
                )}
              </div>
              <EmojiPickerButton onSelect={(emoji) => setDraft((value) => `${value}${emoji}`)} />
              <button type="button" className="composer-tool gift-gold-btn" aria-label="Kirim Gift" title="Kirim Gift" onClick={() => setShowGiftModal(true)}><Gift size={19} /></button>
            </div>
            <textarea ref={composerInputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={handleComposerKey} rows={1} maxLength={4000} style={composerHeight ? { height: composerHeight, maxHeight: '55vh' } : undefined} aria-label="Tulis pesan" placeholder={pendingFile ? `Tambah keterangan untuk ${pendingFile.name}…` : 'Tulis pesan…'} />
            <VoiceRecordButton
              disabled={sending}
              onError={(m) => setNotice(m)}
              onRecorded={async (audioFile) => {
                if (!activeChat) return
                setSending(true)
                try {
                  const uploaded = await uploadAttachment(audioFile)
                  await sendMessage(activeChat.id, '🎤 Pesan suara', uploaded.id)
                  playBubbleSendSound()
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
          <p className="composer-note">Enter untuk mengirim <span>·</span> Klik gambar / tahan pesan untuk aksi</p>
        </> : <div className="welcome-panel"><div className="welcome-art"><span className="welcome-orbit orbit-one" /><span className="welcome-orbit orbit-two" /><span className="welcome-icon" style={{ background: 'rgba(255,255,255,0.9)', overflow: 'hidden', padding: 10 }}><img src="/celoteh-logo.png" alt="CuitCuit" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></span><span className="welcome-spark spark-one" /><span className="welcome-spark spark-two" /></div><span className="section-kicker">HALO, {user.name.split(' ')[0].toUpperCase()}</span><h2>Obrolan baik<br />dimulai dari <em>CuitCuit.</em></h2><p>Pilih percakapan di samping atau cari seseorang untuk memulai cerita baru.</p><button className="welcome-cta" onClick={() => document.getElementById('people-search')?.focus()}>Mulai obrolan <Plus size={16} /></button></div>}
      </section>

      {actionMessageId && (() => {
        const targetMsg = messages.find((m) => m.id === actionMessageId)
        if (!targetMsg) return null
        const previewLabel = targetMsg.attachment?.filename || (parseReplyPrefix(targetMsg.body)?.text ?? targetMsg.body)
        return (
          <div className="msg-action-backdrop" onClick={() => setActionMessageId(null)}>
            <div className="msg-action-popup" role="dialog" aria-modal="true" aria-label="Menu aksi pesan" onClick={(e) => e.stopPropagation()}>
              {editingMessageId === targetMsg.id ? (
                <form className="msg-edit-form" onSubmit={(e) => { e.preventDefault(); void handleSaveEdit() }}>
                  <input
                    type="text"
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    maxLength={4000}
                    autoFocus
                    placeholder="Edit pesan…"
                  />
                  <div className="msg-edit-actions">
                    <button type="button" className="hc-btn-small" onClick={() => { setEditingMessageId(null); setEditDraft('') }}>Batal</button>
                    <button type="submit" className="hc-btn-small is-primary" disabled={!editDraft.trim()}>Simpan</button>
                  </div>
                </form>
              ) : (
                <>
                  {previewLabel && (
                    <p className="msg-action-preview">{previewLabel.length > 72 ? `${previewLabel.slice(0, 72)}…` : previewLabel}</p>
                  )}
                  {renderMessageActionIcons(targetMsg, true)}
                </>
              )}
            </div>
          </div>
        )
      })()}

      {lightboxMessage?.attachment && (
        <div className="lightbox-backdrop" onClick={() => setLightboxMessage(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <img
              src={`/api/file?id=${encodeURIComponent(lightboxMessage.attachment.id)}`}
              alt={lightboxMessage.attachment.filename}
              className="lightbox-image"
            />
            <div className="lightbox-toolbar">
              {renderMessageActionIcons(lightboxMessage, false)}
            </div>
          </div>
        </div>
      )}

      {shareMessage && (
        <div className="share-modal-backdrop" onClick={() => setShareMessage(null)}>
          <div className="share-modal" role="dialog" aria-modal="true" aria-label="Bagikan pesan" onClick={(e) => e.stopPropagation()}>
            <div className="share-modal-header">
              <h3>Bagikan ke orang lain</h3>
              <button type="button" className="clear-search" onClick={() => setShareMessage(null)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>
            <div className="share-modal-actions">
              <button type="button" className="share-quick-btn" onClick={() => void handleNativeShare(shareMessage)}>
                <Share2 size={15} /> Bagikan ke aplikasi lain
              </button>
              <button type="button" className="share-quick-btn" onClick={() => void handleCopyAction(shareMessage)}>
                <Copy size={15} /> Salin
              </button>
            </div>
            <div className="share-recipient-list">
              {chats.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  className="share-recipient-row"
                  disabled={sharingToId === chat.id}
                  onClick={() => void handleForwardToChat(chat)}
                >
                  <Avatar name={chat.peerName} image={chat.peerImage} small />
                  <span>{chat.peerName}</span>
                  <Send size={14} className="share-send-icon" />
                </button>
              ))}
              {chats.length === 0 && <p className="search-hint">Belum ada kontak percakapan lain.</p>}
            </div>
          </div>
        </div>
      )}

      {showGiftModal && activeChat && (
        <GiftModal
          recipientId={activeChat.peerId}
          recipientName={activeChat.peerName}
          onClose={() => setShowGiftModal(false)}
          onSent={async ({ giftLabel, amount, note }) => {
            const giftText = `🎁 Mengirim gift ${giftLabel} sebesar ${amount.toLocaleString('id-ID')} Koin${note ? ` — ${note}` : ''}`
            await sendMessage(activeChat.id, giftText)
            await Promise.all([mutateMessages(), mutateChats()])
            setNotice(`Gift ${giftLabel} berhasil dikirim ke ${activeChat.peerName}.`)
          }}
        />
      )}
      {actionChat && (() => {
        const isMuted = mutedIds.includes(actionChat.id)
        const isBlocked = blockedIds.includes(actionChat.peerId)
        return (
          <div
            className="msg-action-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Aksi untuk ${actionChat.peerName}`}
            onClick={() => setActionChat(null)}
          >
            <div className="msg-action-popup" onClick={(e) => e.stopPropagation()}>
              <p className="msg-action-preview">
                {actionChat.peerName}
                {isMuted ? ' · Silent' : ''}
                {isBlocked ? ' · Diblokir' : ''}
              </p>
              <div className="message-icon-actions is-compact" role="toolbar" aria-label="Aksi kontak">
                <button
                  type="button"
                  className="msg-icon-btn"
                  title="Profil Publik"
                  aria-label="Profil Publik"
                  onClick={() => {
                    const pid = actionChat.peerId
                    setActionChat(null)
                    setProfileUserId(pid)
                  }}
                >
                  <User size={16} />
                </button>
                <button
                  type="button"
                  className="msg-icon-btn"
                  title={isMuted ? 'Aktifkan Suara' : 'Silent'}
                  aria-label={isMuted ? 'Aktifkan Suara' : 'Silent'}
                  onClick={async () => {
                    const cid = actionChat.id
                    const pname = actionChat.peerName
                    setActionChat(null)
                    try {
                      const res = await toggleMuteThread('conversation', cid)
                      await mutateMuted()
                      setNotice(res.muted ? `Obrolan dengan ${pname} disenyapkan.` : `Notifikasi obrolan dengan ${pname} diaktifkan.`)
                    } catch {
                      setNotice('Gagal mengubah status silent.')
                    }
                  }}
                >
                  {isMuted ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </button>
                <button
                  type="button"
                  className="msg-icon-btn"
                  title="Hapus riwayat pesan"
                  aria-label="Hapus riwayat pesan"
                  onClick={async () => {
                    const cid = actionChat.id
                    const pname = actionChat.peerName
                    setActionChat(null)
                    if (!window.confirm(`Hapus riwayat pesan dengan ${pname} hanya untuk Anda?`)) return
                    try {
                      await clearConversationMessages(cid)
                      if (activeId === cid) await mutateMessages([], false)
                      await mutateChats()
                      setNotice(`Riwayat pesan dengan ${pname} dihapus untuk akun Anda.`)
                    } catch {
                      setNotice('Gagal menghapus riwayat pesan.')
                    }
                  }}
                >
                  <Trash2 size={16} />
                </button>
                <button
                  type="button"
                  className="msg-icon-btn"
                  title={isBlocked ? 'Buka Blokir' : 'Blokir'}
                  aria-label={isBlocked ? 'Buka Blokir' : 'Blokir'}
                  style={isBlocked ? { color: '#dc2626' } : undefined}
                  onClick={async () => {
                    const pid = actionChat.peerId
                    const pname = actionChat.peerName
                    setActionChat(null)
                    try {
                      const res = await toggleBlockUser(pid)
                      await mutateBlocked()
                      setNotice(res.blocked ? `${pname} telah diblokir.` : `Blokir ${pname} telah dibuka.`)
                    } catch {
                      setNotice('Gagal memperbarui status blokir.')
                    }
                  }}
                >
                  <Ban size={16} />
                </button>
                <button
                  type="button"
                  className="msg-icon-btn"
                  title="Tutup"
                  aria-label="Tutup"
                  onClick={() => setActionChat(null)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          </div>
        )
      })()}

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
