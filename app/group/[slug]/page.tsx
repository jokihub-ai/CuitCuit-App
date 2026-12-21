import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { GroupShareView } from '@/components/group-share-view'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'

export default async function GroupBySlugPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')

  const { slug } = await params
  const cleanSlug = decodeURIComponent(slug).trim().toLowerCase()
  if (!cleanSlug) notFound()

  await ensureFeatureTables()

  const res = await pool.query<{
    id: string
    name: string
    slug: string
    description: string
    category: string
    privacy: string
    memberCount: string
    isMember: boolean
    pendingInvitationId: string | null
  }>(
    `SELECT
       g."id",
       g."name",
       g."slug",
       g."description",
       g."category",
       g."privacy",
       (SELECT COUNT(*)::text FROM "chat_group_members" m WHERE m."groupId" = g."id") AS "memberCount",
       EXISTS (
         SELECT 1 FROM "chat_group_members" m
         WHERE m."groupId" = g."id" AND m."userId" = $2
       ) AS "isMember",
       (
         SELECT i."id" FROM "entity_invitations" i
         WHERE i."targetType" = 'group'
           AND i."targetId" = g."id"
           AND i."inviteeId" = $2
           AND i."status" = 'pending'
         LIMIT 1
       ) AS "pendingInvitationId"
     FROM "chat_groups" g
     WHERE lower(g."slug") = lower($1)
     LIMIT 1`,
    [cleanSlug, session.user.id],
  )

  const group = res.rows[0]
  if (!group) notFound()

  return (
    <GroupShareView
      group={{
        id: group.id,
        name: group.name,
        description: group.description,
        category: group.category,
        privacy: group.privacy,
        memberCount: Number(group.memberCount) || 0,
        isMember: Boolean(group.isMember),
        pendingInvitationId: group.pendingInvitationId ?? null,
      }}
    />
  )
}
