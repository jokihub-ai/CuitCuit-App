'use client'

import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ArrowLeft, Check, Gift, Globe2, Heart, ImagePlus, Lock, MessageCircle, Plus, Search, Send, Settings, Share2, SmilePlus, UserPlus, Users, X } from 'lucide-react'
import {
  createCommunityPage,
  createPost,
  followCommunityPage,
  getCommunityData,
  searchPagesByName,
  type FeedPost,
  type PageSearchResult,
} from '@/app/actions/community'
import { recordPostShare, togglePostReaction } from '@/app/actions/post-interactions'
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
import { PublicProfileModal } from '@/components/public-profile-modal'
import { GroupGiftModal } from '@/components/group-gift-modal'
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
  onRefresh,
  onNotify,
}: {
  post: FeedPost
  ownId: string
  onOpenProfile: (userId: string) => void
  onRefresh: () => void
  onNotify: (msg: string) => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [reacting, setReacting] = useState(false)
  const [sharing, setSharing] = useState(false)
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
        <span className="avatar avatar-small" style={{ overflow: 'hidden' }}>
          {displayAvatar ? (
            <img src={displayAvatar} alt={post.pageName ?? post.authorName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            initials(post.pageName ?? post.authorName)
          )}
        </span>
        <div className="post-byline">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId)}
            style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, font: 'inherit', textAlign: 'left' }}
          >
            <strong>{post.pageName ?? post.authorName}</strong>
          </button>
          <span>
            {post.pageName ? `Halaman · ${post.authorName}` : 'Status pribadi'} <i>·</i> {postTime(post.createdAt)}
          </span>
        </div>
      </div>
      {post.body && <p className="post-body">{post.body}</p>}
      {post.attachment && (
        <div className="post-media">
          {post.attachment.contentType.startsWith('image/') ? (
            <img src={`/api/file?id=${encodeURIComponent(post.attachment.id)}`} alt={post.attachment.filename} />
          ) : (
            <a href={`/api/file?id=${encodeURIComponent(post.attachment.id)}`} target="_blank" rel="noreferrer" className="post-file">
              <ImagePlus size={18} />
              <span>
                <strong>{post.attachment.filename}</strong>
                <small>PDF · buka lampiran</small>
              </span>
            </a>
          )}
        </div>
      )}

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
          className="hc-post-action-btn"
          onClick={() => void handleShare()}
          disabled={sharing}
        >
          <Share2 size={15} />
          <span>Bagikan{(post.shareCount ?? 0) > 0 ? ` (${post.shareCount})` : ''}</span>
        </button>
      </div>

      <div className="post-footer">
        <span>
          <Lock size={13} />{' '}
          {post.pageId
            ? 'Khusus pengikut halaman'
            : 'Teman & kontak yang menyimpan nomor Anda'}
        </span>
        {post.authorId === ownId && <span className="post-owner">Postinganmu</span>}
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
  const [pageProfileId, setPageProfileId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pageSearchSequence = useRef(0)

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

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.trim() && !pendingFile) return
    setBusy(true)
    setNotice('')
    try {
      const attachment = pendingFile ? await uploadAttachment(pendingFile) : null
      await createPost(draft, selectedPageId || null, attachment?.id ?? null)
      setDraft('')
      setPendingFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await mutate()
    } catch {
      setNotice('Postingan belum berhasil diterbitkan. Periksa lampiran dan coba lagi.')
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
    <main className="community-app">
      <AppRail />
      <div className="community-workspace">
        <AdBanner placement="fanspage" />
        <header className="community-topbar"><div><span className="section-kicker">RUANG PUBLIK CUIT CUIT</span>{focusedPage ? (
            <button type="button" onClick={() => setPageProfileId(focusedPage.id)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, textAlign: 'left', color: 'inherit' }} title="Lihat profil publik halaman">
              <h1>{focusedPage.name}<span className="heading-period">.</span></h1>
            </button>
          ) : (
            <h1>Komunitas<span className="heading-period">.</span></h1>
          )}</div><nav className="section-nav" aria-label="Ruang Cuit Cuit"><Link href="/"><MessageCircle size={14} />Obrolan</Link><Link href="/groups"><Users size={14} />Grup</Link><Link className="section-nav-active" href="/community" aria-current="page"><Globe2 size={14} />Komunitas</Link></nav></header>
        <div className="community-columns">
          <aside className="community-sidebar">
            {focusedPage ? (
              <section className="page-profile-card">
                <Link href="/community" className="back-to-community"><ArrowLeft size={14} /> Semua halaman</Link>
                {focusedPage.bannerUrl && <div style={{ width: '100%', height: 110, borderRadius: 12, marginBottom: 10, background: `center/cover url(${focusedPage.bannerUrl})` }} />}
                <span className="page-emblem" style={{ overflow: 'hidden' }}>{focusedPage.avatarUrl ? <img src={focusedPage.avatarUrl} alt={focusedPage.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={21} />}</span>
                <span className="section-kicker">HALAMAN KOMUNITAS</span>
                <button type="button" onClick={() => setPageProfileId(focusedPage.id)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0, textAlign: 'left', color: 'inherit' }} title="Lihat profil publik halaman"><h2>{focusedPage.name}</h2></button>
                <p>{focusedPage.description || 'Halaman untuk berbagi kabar dan membangun komunitas.'}</p>
                <div className="page-count"><Users size={15} />{focusedPage.followerCount} pengikut · {focusedPage.privacy === 'private' ? 'Privat' : 'Publik'}</div>
                {focusedPage.ownerId === user.id ? (
                  <div className="hc-field-stack" style={{ marginTop: 12, width: '100%' }}>
                    <Link className="hc-btn-small" href="/community/manage">
                      <Settings size={14} /> Pengaturan Halaman (Logo/Banner)
                    </Link>
                    <button type="button" className="hc-btn-small" onClick={() => void handleSharePage(focusedPage.id)}>
                      <Share2 size={14} /> Bagikan Link Halaman
                    </button>
                    <form onSubmit={(e) => void handleInvitePage(e)} className="hc-field-stack" style={{ gap: 6 }}>
                      <input value={inviteTarget} onChange={(e) => setInviteTarget(e.target.value)} placeholder="Undang (email atau nomor HP)" required style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border, #d1d5db)', fontSize: 13 }} />
                      <button type="submit" className="hc-btn-small" disabled={busy}><UserPlus size={14} /> Kirim Undangan</button>
                    </form>
                  </div>
                ) : (
                  <div className="hc-field-stack" style={{ marginTop: 10, width: '100%', gap: 8 }}>
                    {focusedPage.isFollowing ? (
                      <button className="follow-button is-following" onClick={() => void toggleFollow(focusedPage.id, false)}>
                        <Check size={15} /> Mengikuti
                      </button>
                    ) : (
                      <p className="hc-muted" style={{ margin: 0, fontSize: 12 }}>Hanya pengguna yang menerima undangan yang dapat mengikuti halaman ini.</p>
                    )}
                    <button type="button" className="hc-btn-small" onClick={() => setShowPageGift(true)}>
                      <Gift size={14} /> Kirim Gift ke Halaman
                    </button>
                  </div>
                )}
              </section>
            ) : (
              <>
                <div className="community-sidebar-heading"><div><span className="section-kicker">TEMUKAN HALAMAN</span><h2>Halaman</h2></div><div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Link className="new-chat-button" href="/community/manage" aria-label="Pengaturan halaman" title="Pengaturan halaman (logo, banner, dll)"><Settings size={16} /></Link><button className="new-chat-button" aria-label="Buat halaman komunitas" onClick={() => setShowPageForm((value) => !value)}><Plus size={18} /></button></div></div>
                <label className="search-box" htmlFor="page-name-search" style={{ marginBottom: 10 }}>
                  <Search size={15} aria-hidden="true" />
                  <input id="page-name-search" type="search" value={pageQuery} onChange={(e) => void findPages(e.target.value)} placeholder="Cari nama halaman" autoComplete="off" />
                  {pageQuery && <button type="button" className="clear-search" onClick={() => void findPages('')} aria-label="Hapus pencarian halaman"><X size={15} /></button>}
                </label>

                {invitations.length > 0 && !showingPageSearch && (
                  <div className="page-list" style={{ marginBottom: 12 }}>
                    <p className="list-caption">UNDANGAN HALAMAN ({invitations.length})</p>
                    {invitations.map((inv) => (
                      <article key={inv.id} className="page-list-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                        <span><strong>{inv.targetName}</strong><small style={{ display: 'block' }}>Diundang oleh {inv.inviterName}</small></span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(inv.id, 'accept')}><Check size={13} /> Terima</button>
                          <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(inv.id, 'decline')}><X size={13} /> Tolak</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                {showPageForm && <form className="page-create-form" onSubmit={(event) => void submitPage(event)}><label className="form-field"><span>Nama halaman</span><input required minLength={2} maxLength={60} value={pageName} onChange={(event) => setPageName(event.target.value)} placeholder="Nama komunitas" /></label><label className="form-field"><span>Deskripsi</span><textarea maxLength={240} rows={3} value={pageDescription} onChange={(event) => setPageDescription(event.target.value)} placeholder="Apa yang dibagikan halaman ini?" /></label><label className="form-field"><span>Privasi</span><select value={pagePrivacy} onChange={(e) => setPagePrivacy(e.target.value as 'public' | 'private')}><option value="public">Publik (Muncul di daftar & pencarian)</option><option value="private">Privat (Hanya lewat link / undangan)</option></select></label><button className="auth-submit" disabled={busy}>{busy ? 'Membuat…' : 'Buat halaman'}</button></form>}

                {showingPageSearch ? (
                  <div className="page-list">
                    <p className="list-caption">HASIL PENCARIAN HALAMAN</p>
                    {searchingPages && <p className="community-empty-copy">Sedang mencari…</p>}
                    {!searchingPages && pageResults.length === 0 && <p className="community-empty-copy">Tidak ada halaman dengan nama tersebut.</p>}
                    {pageResults.map((page) => (
                      <article key={page.id} className="page-list-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                        <Link href={`/community/${page.slug}`} className="page-list-link">
                          <span className="page-emblem page-emblem-small" style={{ overflow: 'hidden' }}>{page.avatarUrl ? <img src={page.avatarUrl} alt={page.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={16} />}</span>
                          <span><strong>{page.name}</strong><small>{page.followerCount} pengikut · {page.isFollowing ? 'Mengikuti' : page.pendingInvitationId ? 'Ada undangan' : 'Perlu undangan'}</small></span>
                        </Link>
                        {page.pendingInvitationId && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(page.pendingInvitationId!, 'accept')}><Check size={13} /> Terima Undangan</button>
                            <button type="button" className="hc-btn-small" disabled={busy} onClick={() => void handleRespondInvite(page.pendingInvitationId!, 'decline')}><X size={13} /> Tolak</button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="page-list">
                    {promotedPages.length > 0 && (
                      <div className="hc-sponsor-section">
                        <p className="list-caption">HALAMAN DISPONSORI</p>
                        {promotedPages.filter((sp) => sp.entityType === 'page').slice(0, 4).map((sp) => (
                          <article key={sp.id} className="page-list-item hc-sponsor-card">
                            <Link href={sp.slug ? `/community/${sp.slug}` : '/community'} className="page-list-link">
                              <span className="page-emblem page-emblem-small" style={{ overflow: 'hidden' }}>
                                {sp.avatarUrl ? <img src={sp.avatarUrl} alt={sp.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={16} />}
                              </span>
                              <span>
                                <strong>{sp.name} <span className="hc-sponsor-badge">Disponsori</span></strong>
                                <small>{sp.tagline || `${sp.count} pengikut`}</small>
                              </span>
                            </Link>
                          </article>
                        ))}
                      </div>
                    )}
                    {data.pages.length ? data.pages.map((page) => (
                      <article key={page.id} className="page-list-item">
                        <Link href={`/community/${page.slug}`} className="page-list-link">
                          <span className="page-emblem page-emblem-small" style={{ overflow: 'hidden' }}>{page.avatarUrl ? <img src={page.avatarUrl} alt={page.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Globe2 size={16} />}</span>
                          <span><strong>{page.name}</strong><small>{page.followerCount} pengikut</small></span>
                        </Link>
                        {page.ownerId === user.id ? (
                          <button className="page-follow-mini" aria-label={`Bagikan link ${page.name}`} title="Bagikan link halaman" onClick={() => void handleSharePage(page.id)}>
                            <Share2 size={13} />
                          </button>
                        ) : page.isFollowing ? (
                          <button className="page-follow-mini following" aria-label={`Berhenti mengikuti ${page.name}`} onClick={() => void toggleFollow(page.id, false)}>
                            <Check size={14} />
                          </button>
                        ) : null}
                      </article>
                    )) : <p className="community-empty-copy">Belum ada halaman. Jadilah yang pertama membuat ruang komunitas.</p>}
                  </div>
                )}
              </>
            )}
            {notice && <p className="inline-notice" role="status">{notice}</p>}
          </aside>
          <section className="community-feed" aria-label="Feed komunitas">
            {!focusedPage && <form className="post-composer" onSubmit={(event) => void submitPost(event)}><div className="post-composer-head"><span className="avatar avatar-small" style={{ overflow: 'hidden' }}>{user.image ? <img src={user.image} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials(user.name)}</span><span><strong>{user.name}</strong><small>Bagikan sesuatu ke komunitas</small></span></div><textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={2000} aria-label="Tulis postingan" placeholder="Apa yang ingin kamu bagikan?" />{pendingFile && <div className="post-pending-file"><ImagePlus size={15} /><span>{pendingFile.name}</span><button type="button" onClick={() => setPendingFile(null)} aria-label="Hapus lampiran">×</button></div>}<div className="post-composer-actions"><label className="attach-post-button"><ImagePlus size={16} />Lampiran<input ref={fileInputRef} type="file" className="file-input-hidden" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setPendingFile(event.target.files?.[0] ?? null)} /></label><select aria-label="Posting sebagai" value={selectedPageId} onChange={(event) => setSelectedPageId(event.target.value)}><option value="">Profil pribadi</option>{myPages.map((page) => <option key={page.id} value={page.id}>{page.name}</option>)}</select><button className="post-submit" disabled={busy || (!draft.trim() && !pendingFile)}>{busy ? 'Mengirim…' : 'Terbitkan'}<Send size={15} /></button></div></form>}
            {focusedPage && <div className="focused-page-heading"><span className="section-kicker">KABAR TERBARU</span><h2>Postingan dari {focusedPage.name}</h2></div>}
            <div className="feed-list">{feed.length ? feed.map((post) => <PostCard key={post.id} post={post} ownId={user.id} onOpenProfile={setProfileUserId} onRefresh={() => void mutate()} onNotify={setNotice} />) : <div className="feed-empty"><span className="empty-icon"><Globe2 size={20} /></span><strong>{focusedPage ? 'Belum ada postingan' : 'Feed masih baru'}</strong><p>{focusedPage ? 'Postingan dari halaman ini akan tampil di sini.' : 'Buat halaman, ikuti komunitas, atau bagikan kabar pertamamu.'}</p></div>}</div>
          </section>
        </div>
      </div>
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
            setNotice(`Gift ${giftLabel} sebesar Rp${amount.toLocaleString('id-ID')} berhasil dikirim ke halaman ${focusedPage.name} (saldo masuk ke admin halaman).`)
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
