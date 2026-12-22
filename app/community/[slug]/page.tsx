import Link from 'next/link'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { Lock } from 'lucide-react'
import { AppRail } from '@/components/app-rail'
import { CommunityHub } from '@/components/community-hub'
import { getCommunityData } from '@/app/actions/community'
import { getUserAvatar, recordPageView } from '@/app/actions/upgrades'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'

export default async function CommunityDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [{ slug }, data, avatar] = await Promise.all([params, getCommunityData(), getUserAvatar()])
  const cleanSlug = decodeURIComponent(slug).trim().toLowerCase()
  const page = data.pages.find((p) => p.slug.toLowerCase() === cleanSlug)

  if (!page) {
    await ensureFeatureTables()
    const res = await pool.query<{
      id: string
      name: string
      slug: string
      description: string
      privacy: string
      avatarUrl: string | null
      followerCount: string
    }>(
      `SELECT
         c."id",
         c."name",
         c."slug",
         c."description",
         COALESCE(c."privacy", 'public') AS "privacy",
         c."avatarUrl",
         (SELECT COUNT(*)::text FROM "page_follows" f WHERE f."pageId" = c."id") AS "followerCount"
       FROM "community_pages" c
       WHERE lower(c."slug") = lower($1)
       LIMIT 1`,
      [cleanSlug],
    )
    const found = res.rows[0]
    if (!found) notFound()

    return (
      <main className="hc-shell">
        <AppRail />
        <section className="hc-main-area">
          <div className="hc-card hc-field-stack" style={{ maxWidth: 540, margin: '24px auto', textAlign: 'center', alignItems: 'center' }}>
            <img
              src={found.avatarUrl || '/icon-192x192.png'}
              alt={found.name}
              style={{ width: 68, height: 68, borderRadius: 20, objectFit: 'cover', border: '1px solid var(--border)' }}
            />
            <span className="section-kicker">
              HALAMAN · {found.privacy === 'private' ? 'PRIVAT' : 'PUBLIK'}
            </span>
            <h1 style={{ margin: 0, fontSize: 22 }}>{found.name}</h1>
            <p className="hc-muted" style={{ margin: 0 }}>
              {found.description || 'Halaman komunitas di Cuit Cuit.'}
            </p>
            <div className="hc-muted" style={{ fontSize: 12 }}>
              {Number(found.followerCount) || 0} pengikut
            </div>
            <div className="hc-alert" style={{ width: '100%', textAlign: 'left', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Anda belum menjadi anggota/pengikut halaman ini. Konten halaman hanya dapat diakses oleh pengikut yang sudah bergabung atau menerima undangan.
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              <Link className="hc-btn-primary" href="/community" style={{ textDecoration: 'none' }}>
                Kembali ke Halaman
              </Link>
              <Link className="hc-btn-small" href="/" style={{ textDecoration: 'none' }}>
                Ke Beranda Chat
              </Link>
            </div>
          </div>
        </section>
      </main>
    )
  }

  await recordPageView(page.id)
  return (
    <CommunityHub
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email.endsWith('@users.halochat.invalid') ? 'Nomor HP terverifikasi' : session.user.email,
        image: avatar || session.user.image || null,
      }}
      initialData={data}
      focusedSlug={page.slug}
    />
  )
}
