'use client'

import { type ChangeEvent, type FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Eye, Megaphone, Save, Settings, Shield, Trash2, UserPlus } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { PromoteEntityModal } from '@/components/promote-entity-modal'
import {
  addPageModeratorByEmail,
  getPageModerators,
  removePageModerator,
  type PageModeratorItem,
} from '@/app/actions/moderators'
import {
  getMyPagesForManage,
  updatePageSettings,
  type PageManageItem,
} from '@/app/actions/upgrades'

export function PageManageHub({ initialPages }: { initialPages: PageManageItem[] }) {
  const [pages, setPages] = useState(initialPages)
  const [selectedId, setSelectedId] = useState(initialPages[0]?.id ?? '')
  const current = pages.find((p) => p.id === selectedId) ?? null

  const [name, setName] = useState(current?.name ?? '')
  const [slug, setSlug] = useState(current?.slug ?? '')
  const [description, setDescription] = useState(current?.description ?? '')
  const [category, setCategory] = useState(current?.category ?? 'Komunitas')
  const [privacy, setPrivacy] = useState<'public' | 'private'>(current?.privacy === 'private' ? 'private' : 'public')
  const [avatarUrl, setAvatarUrl] = useState(current?.avatarUrl ?? '')
  const [bannerUrl, setBannerUrl] = useState(current?.bannerUrl ?? '')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPromo, setShowPromo] = useState(false)

  // Multi-moderator state
  const [moderators, setModerators] = useState<PageModeratorItem[]>([])
  const [modEmail, setModEmail] = useState('')
  const [modBusy, setModBusy] = useState(false)

  useEffect(() => {
    if (!selectedId) {
      setModerators([])
      return
    }
    let active = true
    getPageModerators(selectedId)
      .then((list) => {
        if (active) setModerators(list)
      })
      .catch(() => {
        if (active) setModerators([])
      })
    return () => {
      active = false
    }
  }, [selectedId])

  function selectPage(p: PageManageItem) {
    setSelectedId(p.id)
    setName(p.name)
    setSlug(p.slug)
    setDescription(p.description)
    setCategory(p.category)
    setPrivacy(p.privacy === 'private' ? 'private' : 'public')
    setAvatarUrl(p.avatarUrl)
    setBannerUrl(p.bannerUrl)
    setMsg('')
  }

  function handleFile(e: ChangeEvent<HTMLInputElement>, setter: (v: string) => void) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 350_000) {
      setMsg('Ukuran gambar maksimal 350 KB agar cepat dimuat.')
      return
    }
    if (file.size > 2 * 1024 * 1024) { setMsg('Ukuran foto/banner maksimal 2 MB.'); e.target.value = ''; return }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result)
    }
    reader.readAsDataURL(file)
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    if (!current) return
    setBusy(true)
    setMsg('')
    try {
      await updatePageSettings({
        pageId: current.id,
        name,
        slug,
        description,
        category,
        privacy,
        avatarUrl,
        bannerUrl,
      })
      setPages(await getMyPagesForManage())
      setMsg('Pengaturan halaman berhasil disimpan.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan halaman.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAddModerator(e: FormEvent) {
    e.preventDefault()
    if (!current || !modEmail.trim()) return
    setModBusy(true)
    setMsg('')
    try {
      const res = await addPageModeratorByEmail(current.id, modEmail)
      setModEmail('')
      setModerators(await getPageModerators(current.id))
      setMsg(`${res.name} berhasil ditambahkan sebagai moderator halaman.`)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menambahkan moderator.')
    } finally {
      setModBusy(false)
    }
  }

  async function handleRemoveModerator(targetUserId: string, modName: string) {
    if (!current) return
    setModBusy(true)
    setMsg('')
    try {
      await removePageModerator(current.id, targetUserId)
      setModerators(await getPageModerators(current.id))
      setMsg(`${modName} dihapus dari daftar moderator.`)
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menghapus moderator.')
    } finally {
      setModBusy(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1><Settings size={20} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Kelola Halaman / Fans Page</h1>
            <p>Atur foto profil, banner, kategori, deskripsi, moderator, dan pantau jumlah views.</p>
          </div>
          <Link className="hc-btn-small" href="/community"><ArrowLeft size={14} /> Kembali ke Halaman</Link>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        {pages.length === 0 ? (
          <div className="hc-card"><p className="hc-muted">Anda belum memiliki halaman / fans page untuk dikelola.</p></div>
        ) : (
          <>
            <div className="hc-tabs">
              {pages.map((p) => (
                <button key={p.id} type="button" className={p.id === selectedId ? 'is-active' : ''} onClick={() => selectPage(p)}>
                  {p.name}
                </button>
              ))}
            </div>

            {current && (
              <div className="hc-stack">
                <div className="hc-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ height: 150, background: bannerUrl ? `center/cover url(${bannerUrl})` : 'linear-gradient(120deg, #0f766e, #34d399)' }} />
                  <div style={{ padding: '0 20px 18px', display: 'flex', alignItems: 'flex-end', gap: 14, marginTop: -32 }}>
                    <div style={{ width: 72, height: 72, borderRadius: 18, border: '3px solid #fff', overflow: 'hidden', background: '#e6f4f1', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#108b78', flexShrink: 0 }}>
                      {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : name.slice(0, 2).toUpperCase()}
                    </div>
                    <div style={{ paddingBottom: 4 }}>
                      <strong style={{ fontSize: 16 }}>
                        {name}{' '}
                        <span className="hc-pill" style={{ background: 'var(--accent)', color: 'var(--primary)' }}>
                          {current.myRole === 'owner' ? 'Pemilik' : 'Moderator'}
                        </span>
                      </strong>
                      <div className="hc-muted">@{current.slug} · {category} · {privacy === 'private' ? 'Halaman Privat' : 'Halaman Publik'} · Umur {current.ageDays}/60 hari · <Eye size={12} style={{ display: 'inline', verticalAlign: '-2px' }} /> {current.viewCount.toLocaleString('id-ID')} views</div>
                    </div>
                  </div>
                </div>

                <form className="hc-card hc-field-stack" onSubmit={(e) => void handleSave(e)}>
                  <h3>Pengaturan Halaman</h3>
                  <label>Nama Halaman<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
                  <label>Username / URL Halaman
                    <input
                      placeholder="mis. cuit-berita"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                      required
                    />
                    {slug && (
                      <small className="hc-muted" style={{ fontWeight: 400 }}>
                        Tautan halaman: <a href={`/community/${slug}`} style={{ color: 'var(--primary)', fontWeight: 600 }}>/community/{slug}</a>
                      </small>
                    )}
                  </label>
                  <label>Deskripsi<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
                  <label>Privasi Halaman
                    <select value={privacy} onChange={(e) => setPrivacy(e.target.value as 'public' | 'private')}>
                      <option value="public">Publik (Muncul di daftar &amp; pencarian komunitas)</option>
                      <option value="private">Privat (Hanya pemilik, pengikut, atau lewat link/undangan)</option>
                    </select>
                  </label>
                  <label>Kategori
                    <select value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="Komunitas">Komunitas</option>
                      <option value="Kreator Digital">Kreator Digital</option>
                      <option value="Bisnis & Brand">Bisnis &amp; Brand</option>
                      <option value="Berita & Media">Berita &amp; Media</option>
                      <option value="Hiburan">Hiburan</option>
                    </select>
                  </label>
                  <label>Foto Profil Halaman (URL atau unggah maks. 350 KB)
                    <input placeholder="https://..." value={avatarUrl.startsWith('data:') ? '' : avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
                    <input type="file" accept="image/*" onChange={(e) => handleFile(e, setAvatarUrl)} />
                  </label>
                  <label>Banner Halaman (URL atau unggah maks. 350 KB)
                    <input placeholder="https://..." value={bannerUrl.startsWith('data:') ? '' : bannerUrl} onChange={(e) => setBannerUrl(e.target.value)} />
                    <input type="file" accept="image/*" onChange={(e) => handleFile(e, setBannerUrl)} />
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="submit" className="hc-btn-primary" disabled={busy}><Save size={15} /> Simpan Pengaturan</button>
                    <button type="button" className="hc-btn-small hc-promo-cta" onClick={() => setShowPromo(true)}><Megaphone size={14} /> Iklankan Halaman</button>
                  </div>
                </form>

                <div className="hc-card">
                  <h3><Shield size={16} /> Moderator Halaman ({moderators.length})</h3>
                  <p className="hc-muted" style={{ margin: 0 }}>
                    Tambahkan lebih dari satu moderator untuk membantu mengelola halaman ini.
                  </p>

                  {current.myRole === 'owner' && (
                    <form className="hc-form-grid" onSubmit={(e) => void handleAddModerator(e)}>
                      <input
                        type="email"
                        placeholder="Email pengguna Cuit Cuit (mis. teman@gmail.com)"
                        value={modEmail}
                        onChange={(e) => setModEmail(e.target.value)}
                        required
                      />
                      <button type="submit" className="hc-btn-primary" disabled={modBusy}>
                        <UserPlus size={15} /> Tambah Moderator
                      </button>
                    </form>
                  )}

                  {moderators.length === 0 ? (
                    <p className="hc-muted">Belum ada moderator tambahan di halaman ini.</p>
                  ) : (
                    <ul className="hc-list">
                      {moderators.map((mod) => (
                        <li key={mod.id} className="hc-list-row">
                          <div>
                            <strong>
                              {mod.name}{' '}
                              <span className="hc-pill" style={{ background: 'var(--accent)', color: 'var(--primary)' }}>
                                Moderator
                              </span>
                            </strong>
                            <div className="hc-muted">{mod.maskedEmail}</div>
                          </div>
                          {current.myRole === 'owner' && (
                            <div className="hc-row-actions">
                              <button
                                type="button"
                                className="hc-icon-danger"
                                title={`Hapus moderator ${mod.name}`}
                                aria-label={`Hapus moderator ${mod.name}`}
                                disabled={modBusy}
                                onClick={() => void handleRemoveModerator(mod.userId, mod.name)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>
      {showPromo && current && (
        <PromoteEntityModal
          entityType="page"
          entityId={current.id}
          entityName={current.name}
          onClose={() => setShowPromo(false)}
          onSuccess={(m) => setMsg(m)}
        />
      )}
    </main>
  )
}
