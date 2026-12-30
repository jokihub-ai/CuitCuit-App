'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

let followsTableReady: Promise<void> | null = null

export async function ensureUserFollowsTable() {
  if (!followsTableReady) {
    followsTableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "user_follows" (
          "id" text PRIMARY KEY NOT NULL,
          "followerId" text NOT NULL,
          "followingId" text NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL,
          UNIQUE ("followerId", "followingId")
        );
        CREATE INDEX IF NOT EXISTS "user_follows_follower_idx" ON "user_follows" ("followerId");
        CREATE INDEX IF NOT EXISTS "user_follows_following_idx" ON "user_follows" ("followingId");
      `)
    })().catch((err) => {
      followsTableReady = null
      throw err
    })
  }
  await followsTableReady
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return session.user
}

export async function getFollowedUserIds(userId: string): Promise<Set<string>> {
  const ids = new Set<string>()
  if (!userId) return ids
  try {
    await ensureUserFollowsTable()
    const res = await pool.query<{ followingId: string }>(
      `SELECT "followingId" FROM "user_follows" WHERE "followerId" = $1`,
      [userId],
    )
    for (const row of res.rows) {
      if (row.followingId) ids.add(row.followingId)
    }
  } catch {
    // Non-fatal fallback
  }
  return ids
}

export async function getUserFollowStats(
  targetUserId: string,
  viewerId?: string,
): Promise<{ followerCount: number; followingCount: number; isFollowing: boolean }> {
  if (!targetUserId) {
    return { followerCount: 0, followingCount: 0, isFollowing: false }
  }
  await ensureUserFollowsTable()
  const [followerRes, followingRes, checkRes] = await Promise.all([
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM "user_follows" WHERE "followingId" = $1`,
      [targetUserId],
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM "user_follows" WHERE "followerId" = $1`,
      [targetUserId],
    ),
    viewerId && viewerId !== targetUserId
      ? pool.query<{ id: string }>(
          `SELECT "id" FROM "user_follows" WHERE "followerId" = $1 AND "followingId" = $2 LIMIT 1`,
          [viewerId, targetUserId],
        )
      : Promise.resolve({ rows: [] as Array<{ id: string }> }),
  ])
  return {
    followerCount: Number(followerRes.rows[0]?.cnt ?? 0),
    followingCount: Number(followingRes.rows[0]?.cnt ?? 0),
    isFollowing: checkRes.rows.length > 0,
  }
}

export async function toggleFollowUser(
  targetUserId: string,
  follow?: boolean,
): Promise<
  | { ok: true; isFollowing: boolean; followerCount: number }
  | { ok: false; error: string }
> {
  try {
    const user = await requireUser()
    await ensureUserFollowsTable()
    const cleanTarget = typeof targetUserId === 'string' ? targetUserId.trim() : ''
    if (!cleanTarget) return { ok: false, error: 'Pengguna tidak valid.' }
    if (cleanTarget === user.id) return { ok: false, error: 'Tidak dapat mengikuti akun sendiri.' }

    const existing = await pool.query<{ id: string }>(
      `SELECT "id" FROM "user_follows" WHERE "followerId" = $1 AND "followingId" = $2 LIMIT 1`,
      [user.id, cleanTarget],
    )
    const currentlyFollowing = existing.rows.length > 0
    const nextFollow = typeof follow === 'boolean' ? follow : !currentlyFollowing

    if (nextFollow && !currentlyFollowing) {
      await pool.query(
        `INSERT INTO "user_follows" ("id", "followerId", "followingId")
         VALUES ($1, $2, $3)
         ON CONFLICT ("followerId", "followingId") DO NOTHING`,
        [`uf_${crypto.randomBytes(8).toString('hex')}`, user.id, cleanTarget],
      )
    } else if (!nextFollow && currentlyFollowing) {
      await pool.query(
        `DELETE FROM "user_follows" WHERE "followerId" = $1 AND "followingId" = $2`,
        [user.id, cleanTarget],
      )
    }

    const stats = await getUserFollowStats(cleanTarget, user.id)
    return {
      ok: true,
      isFollowing: stats.isFollowing,
      followerCount: stats.followerCount,
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal memperbarui status mengikuti.',
    }
  }
}

export async function getFollowerUserIds(userId: string): Promise<Set<string>> {
  const ids = new Set<string>()
  if (!userId) return ids
  try {
    await ensureUserFollowsTable()
    const res = await pool.query<{ followerId: string }>(
      `SELECT "followerId" FROM "user_follows" WHERE "followingId" = $1`,
      [userId],
    )
    for (const row of res.rows) {
      if (row.followerId) ids.add(row.followerId)
    }
  } catch {
    // Non-fatal fallback
  }
  return ids
}
