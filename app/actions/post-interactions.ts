'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

export type PostReactionSummary = {
  emoji: string
  count: number
  mine: boolean
}

export type PostInteractionMap = Record<
  string,
  {
    likeCount: number
    likedByMe: boolean
    shareCount: number
    reactions: PostReactionSummary[]
  }
>

const ALLOWED_EMOJIS = new Set(['LIKE', '👍', '❤️', '😂', '😮', '😢', '🔥'])

let tablesReady: Promise<void> | null = null

export async function ensurePostInteractionTables() {
  if (!tablesReady) {
    tablesReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "post_reactions" (
          "id" text PRIMARY KEY NOT NULL,
          "postId" text NOT NULL,
          "userId" text NOT NULL,
          "emoji" text NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL,
          UNIQUE ("postId", "userId", "emoji")
        );
        CREATE INDEX IF NOT EXISTS "post_reactions_post_idx" ON "post_reactions" ("postId");

        CREATE TABLE IF NOT EXISTS "post_shares" (
          "id" text PRIMARY KEY NOT NULL,
          "postId" text NOT NULL,
          "userId" text NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "post_shares_post_idx" ON "post_shares" ("postId");
      `)
    })().catch((err) => {
      tablesReady = null
      throw err
    })
  }
  await tablesReady
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return session.user
}

export async function getEligibleFriendAndContactIds(userId: string): Promise<Set<string>> {
  const ids = new Set<string>([userId])
  try {
    const [convRes, savedRes, savedMeRes] = await Promise.all([
      pool.query<{ a: string; b: string }>(
        `SELECT "participantOneId" AS a, "participantTwoId" AS b
         FROM "conversations"
         WHERE "participantOneId" = $1 OR "participantTwoId" = $1`,
        [userId],
      ),
      pool.query<{ matched: string }>(
        `SELECT "matchedUserId" AS matched
         FROM "user_contacts"
         WHERE "ownerId" = $1 AND "matchedUserId" IS NOT NULL`,
        [userId],
      ),
      pool.query<{ owner: string }>(
        `SELECT "ownerId" AS owner
         FROM "user_contacts"
         WHERE "matchedUserId" = $1`,
        [userId],
      ),
    ])

    for (const r of convRes.rows) {
      if (r.a) ids.add(r.a)
      if (r.b) ids.add(r.b)
    }
    for (const r of savedRes.rows) {
      if (r.matched) ids.add(r.matched)
    }
    for (const r of savedMeRes.rows) {
      if (r.owner) ids.add(r.owner)
    }
  } catch {
    // Keep at least self on transient error
  }
  return ids
}

export async function canUserInteractWithPost(userId: string, postId: string): Promise<boolean> {
  const postRes = await pool.query<{ authorId: string; pageId: string | null }>(
    `SELECT "authorId", "pageId" FROM "posts" WHERE "id" = $1 LIMIT 1`,
    [postId],
  )
  const post = postRes.rows[0]
  if (!post) return false

  if (post.pageId) {
    // Page post: only owner, moderator, or follower
    const [pageRes, followRes] = await Promise.all([
      pool.query<{ ownerId: string }>(
        `SELECT "ownerId" FROM "community_pages" WHERE "id" = $1 LIMIT 1`,
        [post.pageId],
      ),
      pool.query<{ id: string }>(
        `SELECT "id" FROM "page_follows" WHERE "pageId" = $1 AND "userId" = $2 LIMIT 1`,
        [post.pageId, userId],
      ),
    ])
    if (pageRes.rows[0]?.ownerId === userId) return true
    if (followRes.rows.length > 0) return true
    try {
      const modRes = await pool.query<{ userId: string }>(
        `SELECT "userId" FROM "page_moderators" WHERE "pageId" = $1 AND "userId" = $2 LIMIT 1`,
        [post.pageId, userId],
      )
      if (modRes.rows.length > 0) return true
    } catch {
      // page_moderators may not exist yet
    }
    return false
  }

  // Personal status post: only author, friends (conversation peers), or contacts who saved each other
  if (post.authorId === userId) return true
  const eligible = await getEligibleFriendAndContactIds(userId)
  return eligible.has(post.authorId)
}

export async function loadPostInteractions(
  postIds: string[],
  currentUserId: string,
): Promise<PostInteractionMap> {
  const map: PostInteractionMap = {}
  if (postIds.length === 0) return map
  await ensurePostInteractionTables()

  for (const id of postIds) {
    map[id] = { likeCount: 0, likedByMe: false, shareCount: 0, reactions: [] }
  }

  const [reactRes, shareRes] = await Promise.all([
    pool.query<{ postId: string; emoji: string; userId: string }>(
      `SELECT "postId", "emoji", "userId"
       FROM "post_reactions"
       WHERE "postId" = ANY($1::text[])`,
      [postIds],
    ),
    pool.query<{ postId: string; cnt: string }>(
      `SELECT "postId", COUNT(*)::text AS cnt
       FROM "post_shares"
       WHERE "postId" = ANY($1::text[])
       GROUP BY "postId"`,
      [postIds],
    ),
  ])

  const emojiBuckets = new Map<string, Map<string, { count: number; mine: boolean }>>()
  for (const row of reactRes.rows) {
    const entry = map[row.postId]
    if (!entry) continue
    if (row.emoji === 'LIKE') {
      entry.likeCount += 1
      if (row.userId === currentUserId) entry.likedByMe = true
      continue
    }
    let postBucket = emojiBuckets.get(row.postId)
    if (!postBucket) {
      postBucket = new Map()
      emojiBuckets.set(row.postId, postBucket)
    }
    const prev = postBucket.get(row.emoji) ?? { count: 0, mine: false }
    prev.count += 1
    if (row.userId === currentUserId) prev.mine = true
    postBucket.set(row.emoji, prev)
  }

  for (const [postId, bucket] of emojiBuckets.entries()) {
    map[postId].reactions = Array.from(bucket.entries()).map(([emoji, info]) => ({
      emoji,
      count: info.count,
      mine: info.mine,
    }))
  }

  for (const row of shareRes.rows) {
    if (map[row.postId]) {
      map[row.postId].shareCount = Number(row.cnt) || 0
    }
  }

  return map
}

export async function togglePostReaction(params: {
  postId: string
  emoji: string
}): Promise<{ ok: true; active: boolean } | { ok: false; error: string }> {
  try {
    const user = await requireUser()
    await ensurePostInteractionTables()

    const emoji = (params.emoji ?? '').trim()
    if (!ALLOWED_EMOJIS.has(emoji)) {
      return { ok: false, error: 'Ekspresi emoji tidak didukung.' }
    }

    const allowed = await canUserInteractWithPost(user.id, params.postId)
    if (!allowed) {
      return {
        ok: false,
        error: 'Hanya pengikut halaman atau teman/kontak tersimpan yang dapat memberi reaksi.',
      }
    }

    const existing = await pool.query<{ id: string }>(
      `SELECT "id" FROM "post_reactions" WHERE "postId" = $1 AND "userId" = $2 AND "emoji" = $3 LIMIT 1`,
      [params.postId, user.id, emoji],
    )

    if (existing.rows.length > 0) {
      await pool.query(`DELETE FROM "post_reactions" WHERE "id" = $1`, [existing.rows[0].id])
      return { ok: true, active: false }
    }

    await pool.query(
      `INSERT INTO "post_reactions" ("id", "postId", "userId", "emoji") VALUES ($1, $2, $3, $4)
       ON CONFLICT ("postId", "userId", "emoji") DO NOTHING`,
      [`rx_${crypto.randomBytes(8).toString('hex')}`, params.postId, user.id, emoji],
    )
    return { ok: true, active: true }
  } catch {
    return { ok: false, error: 'Gagal menyimpan reaksi.' }
  }
}

export async function recordPostShare(
  postId: string,
): Promise<{ ok: true; shareCount: number } | { ok: false; error: string }> {
  try {
    const user = await requireUser()
    await ensurePostInteractionTables()

    const allowed = await canUserInteractWithPost(user.id, postId)
    if (!allowed) {
      return {
        ok: false,
        error: 'Hanya pengikut halaman atau teman/kontak tersimpan yang dapat membagikan postingan ini.',
      }
    }

    await pool.query(
      `INSERT INTO "post_shares" ("id", "postId", "userId") VALUES ($1, $2, $3)`,
      [`sh_${crypto.randomBytes(8).toString('hex')}`, postId, user.id],
    )
    const countRes = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM "post_shares" WHERE "postId" = $1`,
      [postId],
    )
    return { ok: true, shareCount: Number(countRes.rows[0]?.cnt ?? 1) }
  } catch {
    return { ok: false, error: 'Gagal membagikan postingan.' }
  }
}
