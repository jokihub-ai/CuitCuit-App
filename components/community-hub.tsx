'use client'

import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ArrowLeft, Check, Copy, Download, Eye, Gift, Globe2, Heart, ImagePlus, Lock, MessageCircle, Paperclip, Pencil, Pin, Plus, Trash2, Search, Send, Settings, Share2, SmilePlus, UserPlus, Users, X } from 'lucide-react'
import {
  createCommunityPage,
  createPost,
  deleteCommunityPost,
  editCommunityPost,
  followCommunityPage,
  getCommunityData,
  searchPagesByName,
  type FeedPost,
  type PageSearchResult,
} from '@/app/actions/community'
import { addPostComment, deletePostComment, getPostComments, recordPostShare, togglePostReaction, type PostCommentItem } from '@/app/actions/post-interactions'
import { getActivePromotions, type PromotedEntityItem } from '@/app/actions/promotions'
import {
  getMyInvitations,
  getOrCreatePageShareToken,
  inviteUserToPage,
  respondToInvitation,
  type InvitationItem,
} from '@/app/actions/invitations'
import { AppRail } from '@/components/app-rail'
import { AdBanner } from '@/components/ad-banner'
import { uploadAttachment } from '@/lib/upload-client'
import { LinkPreviewCard, extractFirstUrl } from '@/components/link-preview-card'
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENT_SIZE, formatFileSize, getAttachmentCategory, getAttachmentLabel } from '@/lib/attachment-utils'
import { getPinnedState, setPinnedItem, type PinnedState } from '@/app/actions/pins'
import { PublicProfileModal } from '@/components/public-profile-modal'
import { GroupGiftModal } from '@/components/group-gift-modal'
import { GiftModal } from '@/components/gift-modal'
import { EntityProfileModal } from '@/components/entity-profile-modal'

type CommunityData = Awaited<ReturnType<typeof getCommunityData>>
type Props = { user: { id: string; name: string; email: string; image?: string | null }; initialData: CommunityData; focusedSlug?: string }

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
}

function postTime(value: Date | string) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥']

function PostCard({
  post,
  ownId,
  onOpenProfile,
  onSendGift,
  onRefresh,
  onNotify,
}: {
  post: FeedPost
  ownId: string
  onOpenProfile: (userId: string) => void
  onSendGift?: (target: { userId: string; name: string }) => void
  onRefresh: () => void
  onNotify: (msg: string) => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [reacting, setReacting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState(post.body)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [comments, setComments] = useState<PostCommentItem[]>([])
  const [commentsLoaded, setCommentsLoaded] = useState(false)
  const [loadingComments, setLoadingComments] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const [sendingComment, setSendingComment] = useState(false)

  async function toggleComments() {
    const next = !commentsOpen
    setCommentsOpen(next)
    if (next && !commentsLoaded) {
      setLoadingComments(true)
      try {
        const list = await getPostComments(post.id)
        setComments(list)
        setCommentsLoaded(true)
      } catch {
        onNotify('Gagal memuat komentar.')
      } finally {
        setLoadingComments(false)
      }
    }
  }

  async function submitComment(e: FormEvent) {
    e.preventDefault()
    if (!commentDraft.trim() || sendingComment) return
    setSendingComment(true)
    try {
      const res = await addPostComment(post.id, commentDraft.trim())
      if (!res.ok) {
        onNotify(res.error)
      } else {
        setComments((prev) => [...prev, res.comment])
        setCommentsLoaded(true)
        setCommentDraft('')
        onRefresh()
      }
    } catch {
      onNotify('Gagal mengirim komentar.')
    } finally {
      setSendingComment(false)
    }
  }

  async function handleDeleteComment(commentId: string) {
    try {
      await deletePostComment(commentId)
      setComments((prev) => prev.filter((c) => c.id !== commentId))
      onNotify('Komentar dihapus.')
      onRefresh()
    } catch {
      onNotify('Gagal menghapus komentar.')
    }
  }
  const displayAvatar = post.pageId ? post.pageAvatarUrl : post.authorImage

  async function handleReaction(emoji: string) {
    if (reacting) return
    setReacting(true)
    setPickerOpen(false)
    try {
      const res = await togglePostReaction({ postId: post.id, emoji })
      if (!res.ok) {
        onNotify(res.error)
      } else {
        onRefresh()
      }
    } finally {
      setReacting(false)
    }
  }

  async function handleShare() {
    if (sharing) return
    setSharing(true)
    try {
      const shareUrl = post.pageSlug
        ? `${window.location.origin}/community/${post.pageSlug}`
        : `${window.location.origin}/community`
      const shareText = `${post.pageName ?? post.authorName}: ${post.body.slice(0, 120)}`
      if (typeof navigator !== 'undefined' && navigator.share) {
        try {
          await navigator.share({ title: post.pageName ?? post.authorName, text: shareText, url: shareUrl })
        } catch {
          // User canceled native share dialog; fallback to copy link below
        }
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText}
${shareUrl}`).catch(() => undefined)
      }
      const res = await recordPostShare(post.id)
      if (!res.ok) {
        onNotify(res.error)
      } else {
        onNotify('Postingan dibagikan & tautan disalin.')
        onRefresh()
      }
    } finally {
      setSharing(false)
    }
  }

  return (
    <article className="post-card">
      <div className="post-head">
        <button
          type="button"
          onClick={() => onOpenProfile(post.authorId)}
          aria-label={`Lihat profil publik ${post.authorName}`}
          title="Lihat profil publik"
          style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', flexShrink: 0 }}
        >
          <span className="avatar avatar-small" style={{ overflow: 'hidden' }}>
            {displayAvatar ? (
              <img src={displayAvatar} alt={post.pageName ?? post.authorName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              initials(post.pageName ?? post.authorName)
            )}
          </span>
        </button>
        <div className="post-byline">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId)}
            style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, font: 'inherit', textAlign: 'left' }}
          >
            <strong>{post.pageName ?? post.authorName}</strong>
          </button>
          <span>
            {post.pageName ? `Status · ${post.pageName}` : 'Status'} <i>·</i> {postTime(post.createdAt)}
          </span>
        </div>
      </div>
      {editing ? (
        <form
          className="msg-edit-form"
          style={{ width: '100%', marginTop: 6 }}
          onSubmit={async (e) => {
            e.preventDefault()
            if (!editBody.trim()) return
            try {
              await editCommunityPost(post.id, editBody.trim())
              setEditing(false)
              onNotify('Postingan diperbarui.')
              onRefresh()
            } catch (err) {
              onNotify(err instanceof Error ? err.message : 'Gagal mengedit postingan.')
            }
          }}
        >
          <input type="text" value={editBody} onChange={(e) => setEditBody(e.target.value)} maxLength={2000} autoFocus />
          <div className="msg-edit-actions">
            <button type="button" className="hc-btn-small" onClick={() => { setEditing(false); setEditBody(post.body) }}>Batal</button>
            <button type="submit" className="hc-btn-small is-primary" disabled={!editBody.trim()}>Simpan</button>
          </div>
        </form>
      ) : (
        <>
          {post.body && <p className="post-body">{post.body}</p>}
          {(() => {
            const url = post.body ? extractFirstUrl(post.body) : null
            return url ? <LinkPreviewCard url={url} compact /> : null
          })()}
        </>
      )}
      {post.attachment && (() => {
        const cat = getAttachmentCategory(post.attachment.contentType, post.attachment.filename)
        const fileUrl = `/api/file?id=${encodeURIComponent(post.attachment.id)}`
        return (
          <div className="post-media">
            {cat === 'image' && <img src={fileUrl} alt={post.attachment.filename} />}
            {cat === 'video' && <video className="message-video" style={{ maxWidth: '100%', width: '100%' }} controls preload="metadata" src={fileUrl} />}
            {cat === 'audio' && <audio controls preload="metadata" src={fileUrl} style={{ width: '100%', height: 38 }} />}
            {!['image', 'video', 'audio'].includes(cat) && (
              <a href={`${fileUrl}&download=1`} target="_blank" rel="noreferrer" className="post-file">
                <Download size={18} />
                <span>
                  <strong>{post.attachment.filename}</strong>
                  <small>{getAttachmentLabel(post.attachment.contentType, post.attachment.filename)} · {formatFileSize(post.attachment.byteSize)}</small>
                </span>
              </a>
            )}
          </div>
        )
      })()}

      {(post.reactions ?? []).length > 0 && (
        <div className="hc-reaction-chips">
          {(post.reactions ?? []).map((r) => (
            <button
              key={r.emoji}
              type="button"
              className={`hc-reaction-chip ${r.mine ? 'is-active' : ''}`}
              onClick={() => void handleReaction(r.emoji)}
              disabled={reacting}
            >
              <span>{r.emoji}</span>
              <span>{r.count}</span>
            </button>
          ))}
        </div>
      )}

      <div className="hc-post-actions">
        <button
          type="button"
          className={`hc-post-action-btn ${post.likedByMe ? 'is-liked' : ''}`}
          onClick={() => void handleReaction('LIKE')}
          disabled={reacting}
          aria-pressed={Boolean(post.likedByMe)}
        >
          <Heart size={15} fill={post.likedByMe ? 'currentColor' : 'none'} />
          <span>Suka{(post.likeCount ?? 0) > 0 ? ` (${post.likeCount})` : ''}</span>
        </button>

        <div className="hc-reaction-wrap">
          <button
            type="button"
            className="hc-post-action-btn"
            onClick={() => setPickerOpen((o) => !o)}
            aria-expanded={pickerOpen}
          >
            <SmilePlus size={15} />
            <span>Ekspresi</span>
          </button>
          {pickerOpen && (
            <div className="hc-reaction-popover" role="menu" aria-label="Pilih ekspresi emoji">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="hc-reaction-emoji-btn"
                  onClick={() => void handleReaction(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`hc-post-action-btn ${commentsOpen ? 'is-liked' : ''}`}
          title="Komentar"
          aria-expanded={commentsOpen}
          onClick={() => void toggleComments()}
        >
          <MessageCircle size={15} />
          <span>Komentar{(commentsLoaded ? comments.length : (post.commentCount ?? 0)) > 0 ? ` (${commentsLoaded ? comments.length : (post.commentCount ?? 0)})` : ''}</span>
        </button>

        <button
          type="button"
          className="hc-post-action-btn"
          title="Salin postingan"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(post.body)
              onNotify('Postingan disalin.')
            } catch {
              onNotify('Gagal menyalin.')
            }
          }}
        >
          <Copy size={14} />
          <span>Salin</span>
        </button>

        {post.authorId === ownId && (
          <button
            type="button"
            className="hc-post-action-btn"
            title="Edit postingan"
            onClick={() => { setEditBody(post.body); setEditing(true) }}
          >
            <Pencil size={14} />
            <span>Edit</span>
          </button>
        )}

        {post.authorId === ownId && (
          <button
            type="button"
            className="hc-post-action-btn"
            title="Hapus postingan"
            style={{ color: '#dc2626' }}
            onClick={async () => {
              if (!window.confirm('Hapus postingan ini?')) return
              try {
                await deleteCommunityPost(post.id)
                onNotify('Postingan dihapus.')
                onRefresh()
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Gagal menghapus postingan.')
              }
            }}
          >
            <Trash2 size={14} />
            <span>Hapus</span>
          </button>
        )}

        {post.authorId !== ownId && onSendGift && (
          <button
            type="button"
            className="hc-post-action-btn"
            title={`Kirim Gift ke ${post.authorName}`}
            onClick={() => onSendGift({ userId: post.authorId, name: post.authorName })}
            style={{ color: '#d97706' }}
          >
            <Gift size={15} />
            <span>Gift</span>
          </button>
        )}

        <button
          type="button"
          className="hc-post-action-btn"
          onClick={() => void handleShare()}
          disabled={sharing}
        >
          <Share2 size={15} />
          <span>Bagikan{(post.shareCount ?? 0) > 0 ? ` (${post.shareCount})` : ''}</span>
        </button>
      </div>

      {commentsOpen && (
        <div
          style={{
            marginTop: 8,
            paddingTop: 10,
            borderTop: '1px solid var(--border, #e5ecea)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {loadingComments ? (
            <p className="hc-muted" style={{ margin: 0 }}>Memuat komentar…</p>
          ) : comments.length === 0 ? (
            <p className="hc-muted" style={{ margin: 0 }}>Belum ada komentar. Jadilah yang pertama!</p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {comments.map((c) => (
                <li
                  key={c.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 10,
                    background: 'var(--background, #f6f9f8)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(c.userId)}
                    style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', flexShrink: 0 }}
                    title={`Lihat profil ${c.authorName}`}
                  >
                    <span className="avatar avatar-small" style={{ width: 26, height: 26, fontSize: 10, overflow: 'hidden' }}>
                      {c.authorImage ? (
                        <img src={c.authorImage} alt={c.authorName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        initials(c.authorName)
                      )}
                    </span>
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => onOpenProfile(c.userId)}
                        style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontSize: 12 }}
                      >
                        <strong>{c.authorName}</strong>
                      </button>
                      <span style={{ fontSize: 10, color: 'var(--muted-foreground, #64748b)' }}>{postTime(c.createdAt)}</span>
                    </div>
                    <p style={{ margin: '2px 0 0', fontSize: 12.5, lineHeight: 1.4, wordBreak: 'break-word' }}>{c.body}</p>
                  </div>
                  {c.userId === ownId && (
                    <button
                      type="button"
                      className="hc-icon-danger"
                      aria-label="Hapus komentar"
                      title="Hapus komentar"
                      onClick={() => void handleDeleteComment(c.id)}
                      style={{ flexShrink: 0, padding: 4 }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={(e) => void submitComment(e)} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="text"
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              placeholder="Tulis komentar…"
              maxLength={1000}
              style={{
                flex: 1,
                minWidth: 0,
                height: 34,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid var(--border, #d8e4e0)',
                background: 'var(--card, #fff)',
                fontSize: 12,
                outline: 'none',
              }}
            />
            <button
              type="submit"
              className="send-button"
              style={{ width: 34, height: 34 }}
              disabled={sendingComment || !commentDraft.trim()}
              aria-label="Kirim komentar"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}

      <div className="post-footer">
        <span>
          <Lock size={13} />{' '}
          {post.pageId
            ? 'Khusus pengikut halaman'
            : 'Teman & kontak yang menyimpan nomor Anda'}
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title="Jumlah tayangan">
            <Eye size={13} /> {post.viewCount ?? 0} tayangan
          </span>
          {post.authorId === ownId && <span className="post-owner">Postinganmu</span>}
        </div>
      </div>
    </article>
  )
}

export function CommunityHub({ user, initialData, focusedSlug }: Props) {
  const [showPageForm, setShowPageForm] = useState(false)
  const [pageName, setPageName] = useState('')
  const [pageDescription, setPageDescription] = useState('')
  const [pagePrivacy, setPagePrivacy] = useState<'public' | 'private'>('public')
  const [pageQuery, setPageQuery] = useState('')
  const [pageResults, setPageResults] = useState<PageSearchResult[]>([])
  const [searchingPages, setSearchingPages] = useState(false)
  const [inviteTarget, setInviteTarget] = useState('')
  const [draft, setDraft] = useState('')
  const [selectedPageId, setSelectedPageId] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [profileUserId, setProfileUserId] = useState<string | null>(null)
  const [showPageGift, setShowPageGift] = useState(false)
  const [giftTarget, setGiftTarget] = useState<{ userId: string; name: string } | null>(null)
  const [pageProfileId, setPageProfileId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pageSearchSequence = useRef(0)
  const [composerHeight, setComposerHeight] = useState<number | null>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const dragStartYRef = useRef<number | null>(null)
  const dragStartHeightRef = useRef<number>(42)

  function startCommunityComposerResize(clientY: number) {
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

  const { data = initialData, mutate } = useSWR<CommunityData>(
    ['halo-community', focusedSlug ?? 'all'],
    () => getCommunityData(),
    { fallbackData: initialData, refreshInterval: 15000, revalidateOnFocus: true },
  )
  const { data: promotedPages = [] } = useSWR<PromotedEntityItem[]>('promoted-pages', () => getActivePromotions('page'), { refreshInterval: 30000 })
  const { data: invitations = [], mutate: mutateInvitations } = useSWR<InvitationItem[]>(
    'my-page-invitations',
    () => getMyInvitations('page'),
    { refreshInterval: 10000 },
  )

  const focusedPage = focusedSlug ? data.pages.find((page) => page.slug === focusedSlug) ?? null : null
  const { data: pinnedState = { itemId: null, canPin: false }, mutate: mutatePin } = useSWR<PinnedState>(
    focusedPage?.id ? ['page-pin', focusedPage.id] : null,
    ([, pid]) => getPinnedState('page', pid as string),
    { refreshInterval: 8000 },
  )
  const feed = focusedSlug ? data.feed.filter((post) => post.pageSlug === focusedSlug) : data.feed
  const myPages = data.pages.filter((page) => page.ownerId === user.id)
  const showingPageSearch = pageQuery.trim().length >= 2

  async function findPages(value: string) {
    setPageQuery(value)
    const sequence = ++pageSearchSequence.current
    if (value.trim().length < 2) {
      setPageResults([])
      setSearchingPages(false)
      return
    }
    setSearchingPages(true)
    try {
      const result = await searchPagesByName(value)
      if (sequence === pageSearchSequence.current) setPageResults(result)
    } catch {
      if (sequence === pageSearchSequence.current) setPageResults([])
    } finally {
      if (sequence === pageSearchSequence.current) setSearchingPages(false)
    }
  }

  async function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      await createCommunityPage(pageName, pageDescription, pagePrivacy)
      await mutate()
      setPageName('')
      setPageDescription('')
      setShowPageForm(false)
    } catch {
      setNotice('Halaman belum dapat dibuat. Periksa nama dan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  function handleSelectAttachment(file: File | null) {
    if (!file) {
      setPendingFile(null)
      return
    }
    if (file.size > MAX_ATTACHMENT_SIZE) {
      setNotice(`Ukuran file melebihi batas maksimal ${formatFileSize(MAX_ATTACHMENT_SIZE)}.`)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setNotice('')
    setPendingFile(file)
  }

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.trim() && !pendingFile) return
    setBusy(true)
    setNotice('')
    try {
      const attachment = pendingFile ? await uploadAttachment(pendingFile) : null
      const targetPageId = focusedPage && focusedPage.ownerId === user.id
        ? focusedPage.id
        : (selectedPageId || null)
      await createPost(draft, targetPageId, attachment?.id ?? null)
      setDraft('')
      setPendingFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await mutate()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Postingan belum berhasil diterbitkan. Periksa lampiran dan coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleFollow(pageId: string, follow: boolean) {
    setNotice('')
    try {
      await followCommunityPage(pageId, follow)
      await mutate()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Perubahan halaman belum tersimpan. Coba lagi.')
    }
  }

  async function handleRespondInvite(invitationId: string, decision: 'accept' | 'decline') {
    setBusy(true)
    setNotice('')
    try {
      await respondToInvitation(invitationId, decision)
      await Promise.all([mutateInvitations(), mutate()])
      if (pageQuery.trim().length >= 2) await findPages(pageQuery)
      setNotice(decision === 'accept' ? 'Undangan diterima! Anda sekarang mengikuti halaman ini.' : 'Undangan ditolak.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal memproses undangan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleInvitePage(event: FormEvent) {
    event.preventDefault()
    if (!focusedPage || !inviteTarget.trim()) return
    setBusy(true)
    setNotice('')
    try {
      const res = await inviteUserToPage(focusedPage.id, inviteTarget)
      setInviteTarget('')
      setNotice(`Undangan mengikuti dikirim ke ${res.inviteeName}.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengirim undangan.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSharePage(pageId: string) {
    setNotice('')
    try {
      const res = await getOrCreatePageShareToken(pageId)
      const fullUrl = `${window.location.origin}${res.path}`
      await navigator.clipboard?.writeText(fullUrl).catch(() => undefined)
      setNotice(`Link halaman disalin (hanya yang memiliki link yang bisa melihat): ${fullUrl}`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membuat link halaman.')
    }
  }

  return (
    <main className={`chat-app groups-app community-chat-layout ${focusedPage ? 'has-active-chat' : ''}`}>
      <AppRail />

      <section className="inbox-panel" aria-label="Daftar halaman komunitas">
        <header className="inbox-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="search-box" htmlFor="page-name-search" style={{ flex: 1, minWidth: 0 }}>
              <Search size={16} aria-hidden="true" />
              <input id="page-name-search" type="search" value={pageQuery} onChange={(e) => void findPages(e.target.value)} placeholder="Cari nama halaman" autoComplete="off" />
              {pageQuery && <button type="button" className="clear-search" onClick={() => void findPages('')} aria-label="Hapus pencarian halaman"><X size={15} /></button>}
            </label>
            <Link className="new-chat-button" style={{ flexShrink: 0 }} href="/community/manage" aria-label="Pengaturan halaman" title="Pengaturan halaman (logo, banner, dll)">
              <Settings size={17} />
            </Link>
            <button className="new-chat-button" style={{ flexShrink: 0 }} aria-label="Buat halaman komunitas" title="Buat halaman baru" onClick={() => setShowPageForm((value) => !value)}>
              <Plus size={19} />
            </button>
          </div>
          <p className="groups-count">{data.pages.length} halaman · undangan masuk: {invitations.length}</p>
        </header>

        <div className="conversation-list">


          {invitations.length > 0 && !showingPageSearch && (
            <div style={{ padding: '0 8px 10px' }}>
              <p className="list-caption">UNDANGAN HALAMAN ({invitations.length})</p>
              {invitations.map((inv) => (
                <article key={inv.id} className="page-list-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, marginBottom: 6 }}>
                  <span><strong>{inv.targetName}</strong><small style={{ display: 'block' }}>Diundang oleh {inv.inviterName}</small></span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(inv.id, 'accept')}><Check size={13} /> Terima</button>
                    <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(inv.id, 'decline')}><X size={13} /> Tolak</button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {showingPageSearch ? (
            <div className="directory-results">
              <p className="list-caption">HASIL PENCARIAN HALAMAN</p>
              {searchingPages && <p className="search-hint">Sedang mencari…</p>}
              {!searchingPages && pageResults.length === 0 && <p className="search-hint">Tidak ada halaman dengan nama tersebut.</p>}
              {pageResults.map((page) => (
                <div key={page.id} className="conversation-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <Link href={`/community/${page.slug}`} style={{ display: 'flex', alignItems: 'center', gap: 11, textDecoration: 'none', color: 'inherit' }}>
                    <span className="group-avatar" style={{ overflow: 'hidden' }}>{page.avatarUrl ? <img src={page.avatarUrl} alt={page.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={18} />}</span>
                    <span className="conversation-copy">
                      <span className="conversation-top"><strong>{page.name}</strong></span>
                      <span className="conversation-bottom"><span>{page.followerCount} pengikut · {page.isFollowing ? 'Mengikuti' : page.pendingInvitationId ? 'Ada undangan' : 'Perlu undangan'}</span></span>
                    </span>
                  </Link>
                  {page.pendingInvitationId && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(page.pendingInvitationId!, 'accept')}><Check size={13} /> Terima Undangan</button>
                      <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(page.pendingInvitationId!, 'decline')}><X size={13} /> Tolak</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <>
              <Link href="/community" className={`conversation-row ${!focusedPage ? 'conversation-selected' : ''}`} style={{ textDecoration: 'none' }}>
                <span className="group-avatar"><Globe2 size={18} /></span>
                <span className="conversation-copy">
                  <span className="conversation-top"><strong>Semua Halaman</strong></span>
                  <span className="conversation-bottom"><span>Feed komunitas & kabar terbaru</span></span>
                </span>
              </Link>

              {promotedPages.length > 0 && (
                <div className="hc-sponsor-section" style={{ padding: '8px 10px 4px' }}>
                  <p className="list-caption">HALAMAN DISPONSORI</p>
                  {promotedPages.filter((sp) => sp.entityType === 'page').slice(0, 4).map((sp) => (
                    <Link key={sp.id} href={sp.slug ? `/community/${sp.slug}` : '/community'} className="conversation-row hc-sponsor-card" style={{ textDecoration: 'none', marginBottom: 4, borderRadius: 10 }}>
                      <span className="group-avatar" style={{ width: 36, height: 36, overflow: 'hidden' }}>
                        {sp.avatarUrl ? <img src={sp.avatarUrl} alt={sp.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={16} />}
                      </span>
                      <span className="conversation-copy">
                        <span className="conversation-top"><strong>{sp.name} <span className="hc-sponsor-badge">Disponsori</span></strong></span>
                        <span className="conversation-bottom"><span>{sp.tagline || `${sp.count} pengikut`}</span></span>
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {data.pages.length ? data.pages.map((page) => (
                <Link
                  key={page.id}
                  href={`/community/${page.slug}`}
                  className={`conversation-row ${focusedPage?.id === page.id ? 'conversation-selected' : ''}`}
                  style={{ textDecoration: 'none' }}
                >
                  <span className="group-avatar" style={{ overflow: 'hidden' }}>
                    {page.avatarUrl ? <img src={page.avatarUrl} alt={page.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={18} />}
                  </span>
                  <span className="conversation-copy">
                    <span className="conversation-top"><strong>{page.name}</strong></span>
                    <span className="conversation-bottom"><span>{page.followerCount} pengikut · {page.privacy === 'private' ? 'Privat' : 'Publik'}</span></span>
                  </span>
                </Link>
              )) : (
                <div className="inbox-empty">
                  <span className="empty-icon"><Globe2 size={21} /></span>
                  <strong>Belum ada halaman</strong>
                  <p>Klik tombol + di atas untuk membuat halaman komunitas pertamamu.</p>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="chat-panel" aria-label={focusedPage ? `Halaman ${focusedPage.name}` : 'Feed komunitas'}>
        <header className="chat-header">
          {focusedPage && (
            <Link href="/community" className="mobile-back" aria-label="Kembali ke daftar halaman">
              <ArrowLeft size={19} />
            </Link>
          )}
          {focusedPage ? (
            <button type="button" onClick={() => setPageProfileId(focusedPage.id)} aria-label={`Lihat profil publik ${focusedPage.name}`} title="Lihat profil publik halaman" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', flexShrink: 0 }}>
              <span className="group-avatar" style={{ overflow: 'hidden' }}>
                {focusedPage.avatarUrl ? <img src={focusedPage.avatarUrl} alt={focusedPage.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={19} />}
              </span>
            </button>
          ) : (
            <span className="group-avatar" style={{ overflow: 'hidden' }}>
              <Globe2 size={19} />
            </span>
          )}
          {focusedPage ? (
            <button type="button" className="chat-contact" onClick={() => setPageProfileId(focusedPage.id)} style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0 }} title="Lihat profil publik halaman">
              <h2>{focusedPage.name}</h2>
              <span>{focusedPage.followerCount} pengikut · {focusedPage.privacy === 'private' ? 'Privat' : 'Publik'}</span>
            </button>
          ) : (
            <div className="chat-contact">
              <h2>Feed Komunitas</h2>
              <span>{feed.length} postingan · kabar terbaru dari semua halaman</span>
            </div>
          )}
          <div className="chat-header-actions">
            {focusedPage ? (
              focusedPage.ownerId === user.id ? (
                <>
                  <button type="button" className="icon-button" aria-label="Bagikan link halaman" title="Bagikan Link Halaman" onClick={() => void handleSharePage(focusedPage.id)}>
                    <Share2 size={18} />
                  </button>
                  <Link href="/community/manage" className="icon-button" aria-label="Pengaturan halaman" title="Pengaturan Halaman">
                    <Settings size={18} />
                  </Link>
                </>
              ) : (
                <>
                  {focusedPage.isFollowing && (
                    <button type="button" className="icon-button" aria-label="Berhenti mengikuti" title="Berhenti mengikuti" onClick={() => void toggleFollow(focusedPage.id, false)}>
                      <Check size={18} />
                    </button>
                  )}
                  <button type="button" className="icon-button gift-gold-btn" aria-label="Kirim gift ke halaman" title="Kirim Gift ke Halaman" onClick={() => setShowPageGift(true)}>
                    <Gift size={18} />
                  </button>
                </>
              )
            ) : (
              <>
                <Link href="/community/manage" className="icon-button" aria-label="Kelola halaman" title="Kelola Halaman">
                  <Settings size={18} />
                </Link>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Buat halaman / FP baru"
                  title="Buat Halaman / FP Baru"
                  onClick={() => setShowPageForm(true)}
                >
                  <Plus size={19} />
                </button>
              </>
            )}
          </div>
        </header>

        <AdBanner placement="fanspage" />

        <div className="message-area community-feed-area">
          {focusedPage && (
            <div className="community-page-hero">
              {focusedPage.bannerUrl && (
                <div className="community-page-banner" style={{ backgroundImage: `url(${focusedPage.bannerUrl})` }} />
              )}
              <p className="community-page-desc">{focusedPage.description || 'Halaman untuk berbagi kabar dan membangun komunitas.'}</p>
              {focusedPage.ownerId === user.id && (
                <form onSubmit={(e) => void handleInvitePage(e)} className="community-inline-invite">
                  <input value={inviteTarget} onChange={(e) => setInviteTarget(e.target.value)} placeholder="Undang pengikut (email atau nomor HP)" required />
                  <button type="submit" className="hc-btn-small" disabled={busy}><UserPlus size={14} /> Undang</button>
                </form>
              )}
            </div>
          )}

          {focusedPage && pinnedState.itemId && (() => {
            const pinnedPost = feed.find((item) => item.id === pinnedState.itemId)
            if (!pinnedPost) return null
            return (
              <div className="pinned-banner" role="region" aria-label="Postingan disematkan">
                <Pin size={14} className="pinned-banner-icon" />
                <div className="pinned-banner-copy">
                  <strong>Postingan disematkan · {pinnedPost.authorName}</strong>
                  <span>{pinnedPost.body}</span>
                </div>
                {pinnedState.canPin && (
                  <button
                    type="button"
                    className="clear-search"
                    aria-label="Lepas sematan"
                    onClick={async () => {
                      await setPinnedItem('page', focusedPage.id, null)
                      await mutatePin()
                      setNotice('Sematan postingan dilepas.')
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )
          })()}

          <div className="feed-list">
            {feed.length ? feed.map((post) => (
              <div key={post.id} className="community-post-wrap">
                {focusedPage && pinnedState.canPin && (
                  <button
                    type="button"
                    className={`community-pin-btn ${pinnedState.itemId === post.id ? 'is-pinned' : ''}`}
                    title={pinnedState.itemId === post.id ? 'Lepas sematan' : 'Sematkan postingan (Admin/Moderator)'}
                    aria-label={pinnedState.itemId === post.id ? 'Lepas sematan' : 'Sematkan postingan'}
                    onClick={async () => {
                      const nextId = pinnedState.itemId === post.id ? null : post.id
                      try {
                        await setPinnedItem('page', focusedPage.id, nextId)
                        await mutatePin()
                        setNotice(nextId ? 'Postingan berhasil disematkan.' : 'Sematan postingan dilepas.')
                      } catch (err) {
                        setNotice(err instanceof Error ? err.message : 'Gagal menyematkan postingan.')
                      }
                    }}
                  >
                    <Pin size={13} /> {pinnedState.itemId === post.id ? 'Disematkan' : 'Pin'}
                  </button>
                )}
                <PostCard post={post} ownId={user.id} onOpenProfile={setProfileUserId} onSendGift={setGiftTarget} onRefresh={() => void mutate()} onNotify={setNotice} />
              </div>
            )) : (
              <div className="feed-empty">
                <span className="empty-icon"><Globe2 size={20} /></span>
                <strong>{focusedPage ? 'Belum ada postingan' : 'Feed masih baru'}</strong>
                <p>{focusedPage ? 'Postingan dari halaman ini akan tampil di sini.' : 'Buat halaman, ikuti komunitas, atau bagikan kabar pertamamu.'}</p>
              </div>
            )}
          </div>
        </div>

        {notice && <p className="inline-notice" role="status">{notice}</p>}

        {(!focusedPage || focusedPage.ownerId === user.id) && (() => {
          const url = extractFirstUrl(draft)
          return url ? (
            <div className="composer-link-preview-wrap">
              <LinkPreviewCard url={url} />
            </div>
          ) : null
        })()}
        {(!focusedPage || focusedPage.ownerId === user.id) && (
          <form className="composer community-composer composer-resizable" onSubmit={(event) => void submitPost(event)}>
            <div
              className="composer-resize-handle"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Tarik untuk mengubah tinggi kolom postingan"
              title="Tarik ke atas/bawah untuk melebarkan kolom postingan"
              onPointerDown={(e) => { e.preventDefault(); startCommunityComposerResize(e.clientY) }}
              onDoubleClick={() => setComposerHeight(null)}
            />
            <div className="composer-tools">
              <label className="composer-tool" aria-label="Lampirkan file" title={`Lampirkan file (maks. ${formatFileSize(MAX_ATTACHMENT_SIZE)})`}>
                <Paperclip size={19} />
                <input ref={fileInputRef} type="file" className="file-input-hidden" accept={ATTACHMENT_ACCEPT} onChange={(event) => handleSelectAttachment(event.target.files?.[0] ?? null)} />
              </label>
              <label className="composer-tool" aria-label="Lampirkan gambar" title={`Lampirkan gambar (maks. ${formatFileSize(MAX_ATTACHMENT_SIZE)})`}>
                <ImagePlus size={19} />
                <input type="file" className="file-input-hidden" accept="image/*" onChange={(event) => handleSelectAttachment(event.target.files?.[0] ?? null)} />
              </label>
            </div>
            <textarea
              ref={composerRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={1}
              maxLength={2000}
              style={composerHeight ? { height: composerHeight, maxHeight: '55vh' } : undefined}
              aria-label="Tulis postingan"
              placeholder={
                pendingFile
                  ? `Lampiran: ${pendingFile.name}`
                  : focusedPage
                    ? `Tulis status untuk ${focusedPage.name}…`
                    : 'Tulis postingan ke komunitas…'
              }
            />
            {pendingFile && (
              <button type="button" className="pending-file-remove" onClick={() => { setPendingFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }} aria-label="Hapus lampiran">
                <X size={15} />
              </button>
            )}
            <button type="submit" className="send-button" aria-label="Terbitkan postingan" disabled={busy || (!draft.trim() && !pendingFile)}>
              <Send size={17} />
            </button>
          </form>
        )}
        {(!focusedPage || focusedPage.ownerId === user.id) && (
          <p className="composer-note">
            {focusedPage
              ? `Posting sebagai ${focusedPage.name} · maks. lampiran ${formatFileSize(MAX_ATTACHMENT_SIZE)}`
              : `Bagikan kabar ke profil pribadi · maks. lampiran ${formatFileSize(MAX_ATTACHMENT_SIZE)}`}
          </p>
        )}
      </section>

      {showPageForm && (
        <div
          className="hc-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Buat halaman atau FP baru"
          onClick={() => setShowPageForm(false)}
        >
          <div
            className="hc-card hc-field-stack"
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(100%, 440px)', background: 'var(--card)', color: 'var(--foreground)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h3 style={{ margin: 0 }}>Buat Halaman / FP Baru</h3>
              <button
                type="button"
                className="icon-button"
                aria-label="Tutup form"
                onClick={() => setShowPageForm(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form className="page-create-form" style={{ margin: 0, padding: 0, border: 0, background: 'transparent' }} onSubmit={(event) => void submitPage(event)}>
              <label className="form-field"><span>Nama status</span><input required minLength={2} maxLength={60} value={pageName} onChange={(event) => setPageName(event.target.value)} placeholder="Nama saluran status" /></label>
              <label className="form-field"><span>Deskripsi</span><textarea maxLength={240} rows={3} value={pageDescription} onChange={(event) => setPageDescription(event.target.value)} placeholder="Apa yang dibagikan di status ini?" /></label>
              <label className="form-field"><span>Privasi</span><select value={pagePrivacy} onChange={(e) => setPagePrivacy(e.target.value as 'public' | 'private')}><option value="public">Publik (Muncul di daftar & pencarian)</option><option value="private">Privat (Hanya lewat link / undangan)</option></select></label>
              <button className="auth-submit" disabled={busy}>{busy ? 'Membuat…' : 'Buat halaman'}</button>
            </form>
          </div>
        </div>
      )}

      {profileUserId && (
        <PublicProfileModal
          userId={profileUserId}
          currentUserId={user.id}
          onClose={() => setProfileUserId(null)}
        />
      )}
      {showPageGift && focusedPage && (
        <GroupGiftModal
          targetKind="halaman"
          targetName={focusedPage.name}
          ownerId={focusedPage.ownerId}
          currentUserId={user.id}
          onClose={() => setShowPageGift(false)}
          onSent={({ giftLabel, amount }) => {
            setNotice(`Gift ${giftLabel} sebesar ${amount.toLocaleString('id-ID')} Koin berhasil dikirim ke halaman ${focusedPage.name} (saldo masuk ke admin halaman).`)
          }}
        />
      )}
      {giftTarget && (
        <GiftModal
          recipientId={giftTarget.userId}
          recipientName={giftTarget.name}
          onClose={() => setGiftTarget(null)}
          onSent={({ giftLabel, amount }) => {
            setNotice(`Gift ${giftLabel} sebesar ${amount.toLocaleString('id-ID')} Koin berhasil dikirim ke ${giftTarget.name}!`)
          }}
        />
      )}
      {pageProfileId && (
        <EntityProfileModal
          kind="page"
          entityId={pageProfileId}
          currentUserId={user.id}
          onClose={() => setPageProfileId(null)}
        />
      )}
    </main>
  )
}
