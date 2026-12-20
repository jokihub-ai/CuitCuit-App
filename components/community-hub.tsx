'use client'

import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ArrowLeft, Check, Globe2, ImagePlus, MessageCircle, Plus, Send, Users } from 'lucide-react'
import { createCommunityPage, createPost, followCommunityPage, getCommunityData, type FeedPost } from '@/app/actions/community'
import { authClient } from '@/lib/auth-client'
import { uploadAttachment } from '@/lib/upload-client'

type CommunityData = Awaited<ReturnType<typeof getCommunityData>>
type Props = { user: { id: string; name: string; email: string }; initialData: CommunityData; focusedSlug?: string }

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
}

function postTime(value: Date | string) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

function PostCard({ post, ownId }: { post: FeedPost; ownId: string }) {
  return (
    <article className="post-card">
      <div className="post-head"><span className="avatar avatar-small">{initials(post.pageName ?? post.authorName)}</span><div className="post-byline"><strong>{post.pageName ?? post.authorName}</strong><span>{post.pageName ? `Halaman komunitas · ${post.authorName}` : 'Postingan komunitas'} <i>·</i> {postTime(post.createdAt)}</span></div></div>
      {post.body && <p className="post-body">{post.body}</p>}
      {post.attachment && <div className="post-media">{post.attachment.contentType.startsWith('image/') ? <img src={`/api/file?id=${encodeURIComponent(post.attachment.id)}`} alt={post.attachment.filename} /> : <a href={`/api/file?id=${encodeURIComponent(post.attachment.id)}`} target="_blank" rel="noreferrer" className="post-file"><ImagePlus size={18} /><span><strong>{post.attachment.filename}</strong><small>PDF · buka lampiran</small></span></a>}</div>}
      <div className="post-footer"><span><Globe2 size={14} /> Terlihat oleh anggota HaloChat</span>{post.authorId === ownId && <span className="post-owner">Postinganmu</span>}</div>
    </article>
  )
}

export function CommunityHub({ user, initialData, focusedSlug }: Props) {
  const [showPageForm, setShowPageForm] = useState(false)
  const [pageName, setPageName] = useState('')
  const [pageDescription, setPageDescription] = useState('')
  const [draft, setDraft] = useState('')
  const [selectedPageId, setSelectedPageId] = useState('')
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { data = initialData, mutate } = useSWR<CommunityData>(
    ['halo-community', focusedSlug ?? 'all'],
    () => getCommunityData(),
    { fallbackData: initialData, refreshInterval: 15000, revalidateOnFocus: true },
  )
  const focusedPage = focusedSlug ? data.pages.find((page) => page.slug === focusedSlug) ?? null : null
  const feed = focusedSlug ? data.feed.filter((post) => post.pageSlug === focusedSlug) : data.feed
  const myPages = data.pages.filter((page) => page.ownerId === user.id)

  async function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      await createCommunityPage(pageName, pageDescription)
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
    try {
      await followCommunityPage(pageId, follow)
      await mutate()
    } catch {
      setNotice('Perubahan halaman belum tersimpan. Coba lagi.')
    }
  }

  async function signOut() {
    await authClient.signOut()
    window.location.assign('/sign-in')
  }

  return (
    <main className="community-app">
      <aside className="app-rail" aria-label="Navigasi utama">
        <Link className="rail-brand" href="/" aria-label="HaloChat beranda"><MessageCircle size={21} strokeWidth={2.4} /></Link>
        <div className="rail-actions"><Link className="rail-button" href="/" aria-label="Obrolan"><MessageCircle size={19} /></Link><Link className="rail-button" href="/groups" aria-label="Grup"><Users size={19} /></Link><Link className="rail-button rail-active" href="/community" aria-label="Komunitas"><Globe2 size={19} /><span className="rail-indicator" /></Link></div>
        <div className="rail-bottom"><button className="rail-button" aria-label="Keluar" onClick={signOut}><ArrowLeft size={18} /></button><span className="avatar avatar-small">{initials(user.name)}</span></div>
      </aside>
      <div className="community-workspace">
        <header className="community-topbar"><div><span className="section-kicker">RUANG PUBLIK HALOCHAT</span><h1>{focusedPage?.name ?? 'Komunitas'}<span className="heading-period">.</span></h1></div><nav className="section-nav" aria-label="Ruang HaloChat"><Link href="/"><MessageCircle size={14} />Obrolan</Link><Link href="/groups"><Users size={14} />Grup</Link><Link className="section-nav-active" href="/community" aria-current="page"><Globe2 size={14} />Komunitas</Link></nav></header>
        <div className="community-columns">
          <aside className="community-sidebar">
            {focusedPage ? <section className="page-profile-card"><Link href="/community" className="back-to-community"><ArrowLeft size={14} /> Semua halaman</Link><span className="page-emblem"><Globe2 size={21} /></span><span className="section-kicker">HALAMAN KOMUNITAS</span><h2>{focusedPage.name}</h2><p>{focusedPage.description || 'Halaman untuk berbagi kabar dan membangun komunitas.'}</p><div className="page-count"><Users size={15} />{focusedPage.followerCount} pengikut</div>{focusedPage.ownerId !== user.id && <button className={`follow-button ${focusedPage.isFollowing ? 'is-following' : ''}`} onClick={() => void toggleFollow(focusedPage.id, !focusedPage.isFollowing)}>{focusedPage.isFollowing ? <><Check size={15} /> Mengikuti</> : <><Plus size={15} /> Ikuti halaman</>}</button>}</section> : <>
              <div className="community-sidebar-heading"><div><span className="section-kicker">TEMUKAN ORANG</span><h2>Halaman</h2></div><button className="new-chat-button" aria-label="Buat halaman komunitas" onClick={() => setShowPageForm((value) => !value)}><Plus size={18} /></button></div>
              {showPageForm && <form className="page-create-form" onSubmit={(event) => void submitPage(event)}><label className="form-field"><span>Nama halaman</span><input required minLength={2} maxLength={60} value={pageName} onChange={(event) => setPageName(event.target.value)} placeholder="Nama komunitas" /></label><label className="form-field"><span>Deskripsi</span><textarea maxLength={240} rows={3} value={pageDescription} onChange={(event) => setPageDescription(event.target.value)} placeholder="Apa yang dibagikan halaman ini?" /></label><button className="auth-submit" disabled={busy}>{busy ? 'Membuat…' : 'Buat halaman'}</button></form>}
              <div className="page-list">{data.pages.length ? data.pages.map((page) => <article key={page.id} className="page-list-item"><Link href={`/community/${page.slug}`} className="page-list-link"><span className="page-emblem page-emblem-small"><Globe2 size={16} /></span><span><strong>{page.name}</strong><small>{page.followerCount} pengikut</small></span></Link>{page.ownerId !== user.id && <button className={`page-follow-mini ${page.isFollowing ? 'following' : ''}`} aria-label={page.isFollowing ? `Berhenti mengikuti ${page.name}` : `Ikuti ${page.name}`} onClick={() => void toggleFollow(page.id, !page.isFollowing)}>{page.isFollowing ? <Check size={14} /> : <Plus size={14} />}</button>}</article>) : <p className="community-empty-copy">Belum ada halaman. Jadilah yang pertama membuat ruang komunitas.</p>}</div>
            </>}
            {notice && <p className="inline-notice" role="status">{notice}</p>}
          </aside>
          <section className="community-feed" aria-label="Feed komunitas">
            {!focusedPage && <form className="post-composer" onSubmit={(event) => void submitPost(event)}><div className="post-composer-head"><span className="avatar avatar-small">{initials(user.name)}</span><span><strong>{user.name}</strong><small>Bagikan sesuatu ke komunitas</small></span></div><textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={2000} aria-label="Tulis postingan" placeholder="Apa yang ingin kamu bagikan?" />{pendingFile && <div className="post-pending-file"><ImagePlus size={15} /><span>{pendingFile.name}</span><button type="button" onClick={() => setPendingFile(null)} aria-label="Hapus lampiran">×</button></div>}<div className="post-composer-actions"><label className="attach-post-button"><ImagePlus size={16} />Lampiran<input ref={fileInputRef} type="file" className="file-input-hidden" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setPendingFile(event.target.files?.[0] ?? null)} /></label><select aria-label="Posting sebagai" value={selectedPageId} onChange={(event) => setSelectedPageId(event.target.value)}><option value="">Profil pribadi</option>{myPages.map((page) => <option key={page.id} value={page.id}>{page.name}</option>)}</select><button className="post-submit" disabled={busy || (!draft.trim() && !pendingFile)}>{busy ? 'Mengirim…' : 'Terbitkan'}<Send size={15} /></button></div></form>}
            {focusedPage && <div className="focused-page-heading"><span className="section-kicker">KABAR TERBARU</span><h2>Postingan dari {focusedPage.name}</h2></div>}
            <div className="feed-list">{feed.length ? feed.map((post) => <PostCard key={post.id} post={post} ownId={user.id} />) : <div className="feed-empty"><span className="empty-icon"><Globe2 size={20} /></span><strong>{focusedPage ? 'Belum ada postingan' : 'Feed masih baru'}</strong><p>{focusedPage ? 'Postingan dari halaman ini akan tampil di sini.' : 'Buat halaman, ikuti komunitas, atau bagikan kabar pertamamu.'}</p></div>}</div>
          </section>
        </div>
      </div>
    </main>
  )
}
