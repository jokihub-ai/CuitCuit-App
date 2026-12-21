'use server'

import { headers } from 'next/headers'
import { and, eq } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { chatGroupMembers, chatGroups, communityPages } from '@/lib/db/schema'
import { ensurePageModeratorsTable } from '@/app/actions/moderators'

export type PinnedState = {
  itemId: string | null
  canPin: boolean
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Unauthorized')
  return session.user
}

async function checkCanPin(targetType: 'group' | 'page', targetId: string, userId: string): Promise<boolean> {
  if (targetType === 'group') {
    const [group] = await db
      .select({ ownerId: chatGroups.ownerId })
      .from(chatGroups)
      .where(eq(chatGroups.id, targetId))
      .limit(1)
    if (!group) return false
    if (group.ownerId === userId) return true
    const [member] = await db
      .select({ role: chatGroupMembers.role })
      .from(chatGroupMembers)
      .where(and(eq(chatGroupMembers.groupId, targetId), eq(chatGroupMembers.userId, userId)))
      .limit(1)
    return member?.role === 'admin' || member?.role === 'moderator' || member?.role === 'owner'
  }

  const [page] = await db
    .select({ ownerId: communityPages.ownerId })
    .from(communityPages)
    .where(eq(communityPages.id, targetId))
    .limit(1)
  if (!page) return false
  if (page.ownerId === userId) return true
  await ensurePageModeratorsTable()
  const modRes = await pool.query(
    `SELECT "id" FROM "page_moderators" WHERE "pageId" = $1 AND "userId" = $2 LIMIT 1`,
    [targetId, userId],
  )
  return modRes.rows.length > 0
}

export async function getPinnedState(targetType: 'group' | 'page', targetId: string): Promise<PinnedState> {
  const user = await requireUser()
  if (!targetId) return { itemId: null, canPin: false }
  await ensureFeatureTables()
  const canPin = await checkCanPin(targetType, targetId, user.id)
  const res = await pool.query<{ itemId: string }>(
    `SELECT "itemId" FROM "pinned_items" WHERE "targetType" = $1 AND "targetId" = $2 LIMIT 1`,
    [targetType, targetId],
  )
  return { itemId: res.rows[0]?.itemId ?? null, canPin }
}

export async function setPinnedItem(
  targetType: 'group' | 'page',
  targetId: string,
  itemId: string | null,
): Promise<PinnedState> {
  const user = await requireUser()
  await ensureFeatureTables()
  const canPin = await checkCanPin(targetType, targetId, user.id)
  if (!canPin) {
    throw new Error('Hanya admin atau moderator yang dapat menyematkan pesan.')
  }
  if (!itemId) {
    await pool.query(
      `DELETE FROM "pinned_items" WHERE "targetType" = $1 AND "targetId" = $2`,
      [targetType, targetId],
    )
    return { itemId: null, canPin: true }
  }
  await pool.query(
    `INSERT INTO "pinned_items" ("targetType", "targetId", "itemId", "pinnedBy", "createdAt")
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT ("targetType", "targetId")
     DO UPDATE SET "itemId" = EXCLUDED."itemId", "pinnedBy" = EXCLUDED."pinnedBy", "createdAt" = now()`,
    [targetType, targetId, itemId, user.id],
  )
  return { itemId, canPin: true }
}
