'use client'

import { type ChangeEvent, type FormEvent, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, Megaphone, MessageCircle, Phone, Save, Settings, Shield, ShieldOff, UserMinus, Volume2, VolumeX,
} from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { useActiveCall } from '@/components/active-call-provider'
import { PromoteEntityModal } from '@/components/promote-entity-modal'
import { startConversation } from '@/app/actions/chat'
import { setGroupMemberRole } from '@/app/actions/moderators'
import {
  getMyGroupsForManage,
  removeGroupMember,
  toggleMuteGroupMember,
  updateGroupSettings,
  type GroupManageItem,
} from '@/app/actions/upgrades'
import { maskEmail } from '@/lib/utils'

type ActiveMemberCall = {
  userId: string
  name: string
  callType: 'voice' | 'video'
}

export function GroupManageHub({ initialGroups }: { initialGroups: GroupManageItem[] }) {
  const router = useRouter()
  const [groups, setGroups] = useState(initialGroups)
  const [selectedId, setSelectedId] = useState(initialGroups[0]?.id ?? '')
  const current = groups.find((g) => g.id === selectedId) ?? null

  const [name, setName] = useState(current?.name ?? '')
  const [slug, setSlug] = useState(current?.slug ?? '')
  const [description, setDescription] = useState(current?.description ?? '')
  const [category, setCategory] = useState(current?.category ?? 'Umum')
  const [privacy, setPrivacy] = useState<'public' | 'private'>(current?.privacy === 'private' ? 'private' : 'public')
  const [avatarUrl, setAvatarUrl] = useState(current?.avatarUrl ?? '')
  const [bannerUrl, setBannerUrl] = useState(current?.bannerUrl ?? '')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPromo, setShowPromo] = useState(false)
  const { startSingleCall } = useActiveCall()

  function selectGroup(g: GroupManageItem) {
    setSelectedId(g.id)
    setName(g.name)
    setSlug(g.slug ?? '')
    setDescription(g.description)
    setCategory(g.category)
    setPrivacy(g.privacy === 'private' ? 'private' : 'public')
    setAvatarUrl(g.avatarUrl)
    setBannerUrl(g.bannerUrl)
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

  async function refresh() {
    const updated = await getMyGroupsForManage()
    setGroups(updated)
  }

  async function handleStartChat(userId: string) {
    try {
      await startConversation(userId)
      router.push('/')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal membuka obrolan.')
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    if (!current) return
    setBusy(true)
    setMsg('')
    try {
      await updateGroupSettings({
        groupId: current.id,
        name,
        slug,
        description,
        category,
        privacy,
        avatarUrl,
        bannerUrl,
      })
      await refresh()
      setMsg('Pengaturan grup berhasil disimpan.')
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan grup.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1><Settings size={20} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />Kelola Grup</h1>
            <p>Atur foto profil, banner, kategori, privasi, serta moderasi anggota (mute/keluarkan).</p>
          </div>
          <Link className="hc-btn-small" href="/groups"><ArrowLeft size={14} /> Kembali ke Grup</Link>
        </header>

        {msg && <div className="hc-alert">{msg}</div>}

        {groups.length === 0 ? (
          <div className="hc-card"><p className="hc-muted">Anda belum memiliki grup untuk dikelola.</p></div>
        ) : (
          <>
            <div className="hc-tabs">
              {groups.map((g) => (
                <button key={g.id} type="button" className={g.id === selectedId ? 'is-active' : ''} onClick={() => selectGroup(g)}>
                  {g.name}
                </button>
              ))}
            </div>

            {current && (
              <div className="hc-stack">
                <div className="hc-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ height: 150, background: bannerUrl ? `center/cover url(${bannerUrl})` : 'linear-gradient(120deg, #108b78, #2ec4b6)' }} />
                  <div style={{ padding: '0 20px 18px', display: 'flex', alignItems: 'flex-end', gap: 14, marginTop: -32 }}>
                    <div style={{ width: 72, height: 72, borderRadius: 18, border: '3px solid #fff', overflow: 'hidden', background: '#e6f4f1', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#108b78', flexShrink: 0 }}>
                      {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : name.slice(0, 2).toUpperCase()}
                    </div>
                    <div style={{ paddingBottom: 4 }}>
                      <strong style={{ fontSize: 16 }}>{name}</strong>
                      <div className="hc-muted">{current.slug ? `@${current.slug} · ` : ''}{category} · {privacy === 'private' ? 'Grup Privat' : 'Grup Publik'} · Umur {current.ageDays} hari · {current.activeMembers} anggota aktif</div>
                    </div>
                  </div>
                </div>

                <form className="hc-card hc-field-stack" onSubmit={(e) => void handleSave(e)}>
                  <h3>Pengaturan Grup</h3>
                  <label>Nama Grup<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
                  <label>Username / URL Grup
                    <input
                      placeholder="mis. komunitas-kopi"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                    />
                    {slug && (
                      <small className="hc-muted" style={{ fontWeight: 400 }}>
                        Tautan grup: <a href={`/group/${slug}`} style={{ color: 'var(--primary)', fontWeight: 600 }}>/group/{slug}</a>
                      </small>
                    )}
                  </label>
                  <label>Deskripsi<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
                  <label>Kategori
                    <select value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="Umum">Umum</option>
                      <option value="Komunitas">Komunitas</option>
                      <option value="Bisnis & Jual Beli">Bisnis & Jual Beli</option>
                      <option value="Hobi & Hiburan">Hobi & Hiburan</option>
                      <option value="Pendidikan">Pendidikan</option>
                    </select>
                  </label>
                  <label>Privasi Grup
                    <select value={privacy} onChange={(e) => setPrivacy(e.target.value as 'public' | 'private')}>
                      <option value="public">Publik (Semua orang dapat menemukan)</option>
                      <option value="private">Privat (Hanya anggota)</option>
                    </select>
                  </label>
                  <label>Foto Profil Grup (URL atau unggah maks. 350 KB)
                    <input placeholder="https://..." value={avatarUrl.startsWith('data:') ? '' : avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
                    <input type="file" accept="image/*" onChange={(e) => handleFile(e, setAvatarUrl)} />
                  </label>
                  <label>Banner Grup (URL atau unggah maks. 350 KB)
                    <input placeholder="https://..." value={bannerUrl.startsWith('data:') ? '' : bannerUrl} onChange={(e) => setBannerUrl(e.target.value)} />
                    <input type="file" accept="image/*" onChange={(e) => handleFile(e, setBannerUrl)} />
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="submit" className="hc-btn-primary" disabled={busy}><Save size={15} /> Simpan Pengaturan</button>
                    <button type="button" className="hc-btn-small hc-promo-cta" onClick={() => setShowPromo(true)}><Megaphone size={14} /> Iklankan Grup</button>
                  </div>
                </form>

                <div className="hc-card">
                  <h3>Anggota Grup ({current.members.length})</h3>
                  <ul className="hc-list">
                    {current.members.map((m) => (
                      <li key={m.memberId} className="hc-list-row">
                        <div>
                          <strong>
                            {m.name}{' '}
                            {m.role === 'owner' && <span className="hc-pill">Admin</span>}{' '}
                            {m.role === 'moderator' && <span className="hc-pill" style={{ background: 'var(--accent)', color: 'var(--primary)' }}>Moderator</span>}{' '}
                            {m.isMuted && <span className="hc-pill">Dibisukan</span>}
                          </strong>
                          <div className="hc-muted">{maskEmail(m.email)}</div>
                        </div>
                        {m.role !== 'owner' && (
                          <div className="hc-row-actions" style={{ flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="hc-btn-small"
                              title={`Chat dengan ${m.name}`}
                              aria-label={`Chat dengan ${m.name}`}
                              onClick={() => void handleStartChat(m.userId)}
                            >
                              <MessageCircle size={13} /> Chat
                            </button>
                            <button
                              type="button"
                              className="hc-btn-small"
                              title={`Telepon ${m.name}`}
                              aria-label={`Telepon ${m.name}`}
                              onClick={() => startSingleCall({ peerId: m.userId, peerName: m.name, callType: 'voice' })}
                            >
                              <Phone size={13} /> Call
                            </button>
                            {current.myRole === 'owner' && (
                              <button
                                type="button"
                                className="hc-btn-small"
                                title={m.role === 'moderator' ? `Lepas moderator ${m.name}` : `Jadikan ${m.name} moderator`}
                                onClick={async () => {
                                  try {
                                    const nextRole = m.role === 'moderator' ? 'member' : 'moderator'
                                    await setGroupMemberRole(current.id, m.userId, nextRole)
                                    await refresh()
                                    setMsg(nextRole === 'moderator' ? `${m.name} kini menjadi moderator grup.` : `Status moderator ${m.name} dilepas.`)
                                  } catch (err) {
                                    setMsg(err instanceof Error ? err.message : 'Gagal mengubah peran anggota.')
                                  }
                                }}
                              >
                                {m.role === 'moderator' ? <><ShieldOff size={13} /> Lepas Mod</> : <><Shield size={13} /> Jadikan Mod</>}
                              </button>
                            )}
                            <button
                              type="button"
                              className="hc-btn-small"
                              onClick={async () => {
                                try {
                                  await toggleMuteGroupMember(current.id, m.userId)
                                  await refresh()
                                  setMsg(`Status bisu ${m.name} diperbarui.`)
                                } catch (err) {
                                  setMsg(err instanceof Error ? err.message : 'Gagal membisukan anggota.')
                                }
                              }}
                            >
                              {m.isMuted ? <><Volume2 size={13} /> Unmute</> : <><VolumeX size={13} /> Mute</>}
                            </button>
                            <button
                              type="button"
                              className="hc-icon-danger"
                              title="Keluarkan dari grup"
                              aria-label={`Keluarkan ${m.name} dari grup`}
                              onClick={async () => {
                                try {
                                  await removeGroupMember(current.id, m.userId)
                                  await refresh()
                                  setMsg(`${m.name} dikeluarkan dari grup.`)
                                } catch (err) {
                                  setMsg(err instanceof Error ? err.message : 'Gagal mengeluarkan anggota.')
                                }
                              }}
                            >
                              <UserMinus size={14} />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </>
        )}
      </section>
      {showPromo && current && (
        <PromoteEntityModal
          entityType="group"
          entityId={current.id}
          entityName={current.name}
          onClose={() => setShowPromo(false)}
          onSuccess={(m) => setMsg(m)}
        />
      )}
    </main>
  )
}
