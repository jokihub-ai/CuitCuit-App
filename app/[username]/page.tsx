import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { PublicUsernameProfile } from '@/components/public-username-profile'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { RESERVED_USER_SLUGS } from '@/lib/username'

export default async function UserProfileByUsernamePage({
  params,
}: {
  params: Promise<{ username: string }>
}) {
  const { username } = await params
  const slug = decodeURIComponent(username).trim().toLowerCase()
  if (!slug || RESERVED_USER_SLUGS.has(slug)) notFound()

  await ensureFeatureTables()

  const res = await pool.query<{
    id: string
    name: string
    email: string
    image: string | null
    username: string
    phone: string
    about: string
  }>(
    `SELECT u."id", u."name", u."email", u."image", s."username", s."phone", s."about"
     FROM "user_settings" s
     INNER JOIN "user" u ON u."id" = s."userId"
     WHERE lower(s."username") = lower($1)
     LIMIT 1`,
    [slug],
  )

  const row = res.rows[0]
  if (!row) notFound()

  const hdrs = await headers()
  const session = await auth.api.getSession({ headers: hdrs })
  const isSignedIn = Boolean(session?.user)
  const isSelf = session?.user?.id === row.id

  const host = hdrs.get('x-forwarded-host') || hdrs.get('host') || ''
  const proto = hdrs.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https')
  const profileUrl = host ? `${proto}://${host}/${row.username}` : `/${row.username}`

  const publicEmail = row.email.endsWith('@users.halochat.invalid')
    ? 'Nomor HP terverifikasi'
    : row.email

  return (
    <PublicUsernameProfile
      profile={{
        id: row.id,
        name: row.name,
        username: row.username,
        profileUrl,
        email: publicEmail,
        phone: row.phone,
        image: row.image,
        about: (row.about || 'Halo! Saya menggunakan CuitCuit.').replace(/halochat/gi, 'CuitCuit'),
        isSelf,
        isSignedIn,
      }}
    />
  )
}
