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
    image: string | null
    username: string
    about: string
  }>(
    `SELECT u."id", u."name", u."image", s."username", s."about"
     FROM "user_settings" s
     INNER JOIN "user" u ON u."id" = s."userId"
     WHERE lower(s."username") = lower($1)
     LIMIT 1`,
    [slug],
  )

  const row = res.rows[0]
  if (!row) notFound()

  const session = await auth.api.getSession({ headers: await headers() })
  const isSignedIn = Boolean(session?.user)
  const isSelf = session?.user?.id === row.id

  return (
    <PublicUsernameProfile
      profile={{
        id: row.id,
        name: row.name,
        username: row.username,
        image: row.image,
        about: row.about,
        isSelf,
        isSignedIn,
      }}
    />
  )
}
