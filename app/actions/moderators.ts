'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, eq } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { chatGroupMembers, chatGroups, communityPages, users } from '@/lib/db/schema'
import { maskEmail } from '@/lib/utils'

export type PageModeratorItem = {
  id: string
  pageId: string
  userId: string
  name: string
  maskedEmail: string
  createdAt: string
}

let modTableReady: Promise<void> | null = null

export async function ensurePageModeratorsTable() {
  if (!modTableReady) {
    modTableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "page_moderators" (
          "id" text PRIMARY KEY NOT NULL,
          "pageId" text NOT NULL,
          "userId" text NOT NULL,
          "addedBy" text NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL,
          CONSTRAINT "page_moderators_unique" UNIQUE("pageId", "userId")
        );
        CREATE INDEX IF NOT EXISTS "page_moderators_page_idx" ON "page_moderators" ("pageId");
        CREATE INDEX IF NOT EXISTS "page_moderators_user_idx" ON "page_moderators" ("userId");
      `)
    })().catch((err) => {
      modTableReady = null
      throw err
    })
  }
  await modTableReady
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return session.user
}

/* ==================== GRUP ==================== */

export async function setGroupMemberRole(
  groupId: string,
  targetUserId: string,
  role: 'moderator' | 'member',
): Promise<{ role: 'moderator' | 'member' }> {
  const user = await requireUser()
  const [group] = await db
    .select({ id: chatGroups.id, ownerId: chatGroups.ownerId })
    .from(chatGroups)
    .where(and(eq(chatGroups.id, groupId), eq(chatGroups.ownerId, user.id)))
  if (!group) throw new Error('Hanya pemilik grup yang dapat mengatur moderator.')
  if (targetUserId === group.ownerId) throw new Error('Peran pemilik grup tidak dapat diubah.')

  const [member] = await db
    .select({ id: chatGroupMembers.id })
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, targetUserId)))
  if (!member) throw new Error('Anggota grup tidak ditemukan.')

  const nextRole = role === 'moderator' ? 'moderator' : 'member'
  await db
    .update(chatGroupMembers)
    .set({ role: nextRole })
    .where(eq(chatGroupMembers.id, member.id))

  return { role: nextRole }
}

/* ==================== HALAMAN / FANS PAGE ==================== */

export async function getPageModerators(pageId: string): Promise<PageModeratorItem[]> {
  const user = await requireUser()
  await ensurePageModeratorsTable()

  const [page] = await db
    .select({ id: communityPages.id, ownerId: communityPages.ownerId })
    .from(communityPages)
    .where(eq(communityPages.id, pageId))
  if (!page) throw new Error('Halaman tidak ditemukan.')

  if (page.ownerId !== user.id) {
    const checkMod = await pool.query<{ id: string }>(
      `SELECT "id" FROM "page_moderators" WHERE "pageId" = $1 AND "userId" = $2 LIMIT 1`,
      [pageId, user.id],
    )
    if (checkMod.rows.length === 0) {
      throw new Error('Anda tidak memiliki akses ke moderator halaman ini.')
    }
  }

  const rows = await pool.query<{
    id: string
    pageId: string
    userId: string
    name: string | null
    email: string | null
    createdAt: Date | string
  }>(
    `SELECT pm."id", pm."pageId", pm."userId", u."name", u."email", pm."createdAt"
     FROM "page_moderators" pm
     LEFT JOIN "user" u ON u."id" = pm."userId"
     WHERE pm."pageId" = $1
     ORDER BY pm."createdAt" ASC`,
    [pageId],
  )

  return rows.rows.map((r) => ({
    id: r.id,
    pageId: r.pageId,
    userId: r.userId,
    name: r.name ?? 'Pengguna Cuit Cuit',
    maskedEmail: maskEmail(r.email ?? ''),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }))
}

export async function addPageModeratorByEmail(
  pageId: string,
  rawEmail: string,
): Promise<{ ok: true; name: string }> {
  const user = await requireUser()
  await ensurePageModeratorsTable()

  const email = rawEmail.trim().toLowerCase()
  if (!email || !email.includes('@')) {
    throw new Error('Masukkan alamat email pengguna yang valid.')
  }

  const [page] = await db
    .select({ id: communityPages.id, ownerId: communityPages.ownerId })
    .from(communityPages)
    .where(and(eq(communityPages.id, pageId), eq(communityPages.ownerId, user.id)))
  if (!page) throw new Error('Hanya pemilik halaman yang dapat menambah moderator.')

  const [target] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)

  if (!target) {
    // Fallback case-insensitive lookup
    const ci = await pool.query<{ id: string; name: string; email: string }>(
      `SELECT "id", "name", "email" FROM "user" WHERE LOWER("email") = $1 LIMIT 1`,
      [email],
    )
    if (ci.rows.length === 0) {
      throw new Error('Pengguna dengan email tersebut belum terdaftar di Cuit Cuit.')
    }
    const found = ci.rows[0]
    if (found.id === page.ownerId) throw new Error('Pemilik halaman sudah memiliki akses penuh.')
    await pool.query(
      `INSERT INTO "page_moderators" ("id", "pageId", "userId", "addedBy")
       VALUES ($1, $2, $3, $4)
       ON CONFLICT ("pageId", "userId") DO NOTHING`,
      [makeId('pmod'), pageId, found.id, user.id],
    )
    return { ok: true, name: found.name }
  }

  if (target.id === page.ownerId) {
    throw new Error('Pemilik halaman sudah memiliki akses penuh.')
  }

  await pool.query(
    `INSERT INTO "page_moderators" ("id", "pageId", "userId", "addedBy")
     VALUES ($1, $2, $3, $4)
     ON CONFLICT ("pageId", "userId") DO NOTHING`,
    [makeId('pmod'), pageId, target.id, user.id],
  )

  return { ok: true, name: target.name }
}

export async function removePageModerator(
  pageId: string,
  targetUserId: string,
): Promise<{ ok: true }> {
  const user = await requireUser()
  await ensurePageModeratorsTable()

  const [page] = await db
    .select({ id: communityPages.id, ownerId: communityPages.ownerId })
    .from(communityPages)
    .where(and(eq(communityPages.id, pageId), eq(communityPages.ownerId, user.id)))
  if (!page) throw new Error('Hanya pemilik halaman yang dapat menghapus moderator.')

  await pool.query(
    `DELETE FROM "page_moderators" WHERE "pageId" = $1 AND "userId" = $2`,
    [pageId, targetUserId],
  )

  return { ok: true }
}
