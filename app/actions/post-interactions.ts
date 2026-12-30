'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { getFollowerUserIds } from '@/app/actions/follows'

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
    commentCount: number
    viewCount: number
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

        CREATE TABLE IF NOT EXISTS "post_comments" (
          "id" text PRIMARY KEY NOT NULL,
          "postId" text NOT NULL,
          "userId" text NOT NULL,
          "body" text NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "post_comments_post_idx" ON "post_comments" ("postId");

        CREATE TABLE IF NOT EXISTS "post_views" (
          "id" text PRIMARY KEY NOT NULL,
          "postId" text NOT NULL,
          "userId" text NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL,
          UNIQUE ("postId", "userId")
        );
        CREATE INDEX IF NOT EXISTS "post_views_post_idx" ON "post_views" ("postId");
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
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id || session.user.id !== userId) {
    return new Set<string>()
  }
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
    const followerIds = await getFollowerUserIds(userId)
    for (const fid of followerIds) {
      if (fid) ids.add(fid)
    }
  } catch {
    // Keep at least self on transient error
  }
  return ids
}

export async function canUserInteractWithPost(userId: string, postId: string): Promise<boolean> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id || session.user.id !== userId) return false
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
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id || session.user.id !== currentUserId) return map
  await ensurePostInteractionTables()

  for (const id of postIds) {
    map[id] = { likeCount: 0, likedByMe: false, shareCount: 0, commentCount: 0, viewCount: 0, reactions: [] }
  }

  if (currentUserId && postIds.length > 0) {
    try {
      const viewIds = postIds.map((pid) => `pv_${pid}_${currentUserId}`)
      await pool.query(
        `INSERT INTO "post_views" ("id", "postId", "userId")
         SELECT u.id, u.post_id, $3
         FROM UNNEST($1::text[], $2::text[]) AS u(id, post_id)
         ON CONFLICT ("postId", "userId") DO NOTHING`,
        [viewIds, postIds, currentUserId],
      )
    } catch {
      // Non-fatal: still display existing counts
    }
  }

  const [reactRes, shareRes, commentRes, viewRes] = await Promise.all([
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
    pool.query<{ postId: string; cnt: string }>(
      `SELECT "postId", COUNT(*)::text AS cnt
       FROM "post_comments"
       WHERE "postId" = ANY($1::text[])
       GROUP BY "postId"`,
      [postIds],
    ),
    pool.query<{ postId: string; cnt: string }>(
      `SELECT "postId", COUNT(*)::text AS cnt
       FROM "post_views"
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

  for (const row of commentRes.rows) {
    if (map[row.postId]) {
      map[row.postId].commentCount = Number(row.cnt) || 0
    }
  }

  for (const row of viewRes.rows) {
    if (map[row.postId]) {
      map[row.postId].viewCount = Number(row.cnt) || 0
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
        error: 'Hanya pengikut atau teman/kontak tersimpan yang dapat memberi reaksi pada status ini.',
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
        error: 'Hanya pengikut atau teman/kontak tersimpan yang dapat membagikan status ini.',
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


export type PostCommentItem = {
  id: string
  postId: string
  userId: string
  authorName: string
  authorImage: string | null
  body: string
  createdAt: string
}

export async function getPostComments(postId: string): Promise<PostCommentItem[]> {
  const user = await requireUser()
  await ensurePostInteractionTables()
  const cleanPostId = typeof postId === 'string' ? postId.trim() : ''
  if (!cleanPostId) return []
  const allowed = await canUserInteractWithPost(user.id, cleanPostId)
  if (!allowed) return []
  const res = await pool.query<{
    id: string
    postId: string
    userId: string
    authorName: string
    authorImage: string | null
    body: string
    createdAt: Date | string
  }>(
    `SELECT c."id", c."postId", c."userId", u."name" AS "authorName", u."image" AS "authorImage", c."body", c."createdAt"
     FROM "post_comments" c
     INNER JOIN "user" u ON u."id" = c."userId"
     WHERE c."postId" = $1
     ORDER BY c."createdAt" ASC
     LIMIT 100`,
    [cleanPostId],
  )
  return res.rows.map((r) => ({
    id: r.id,
    postId: r.postId,
    userId: r.userId,
    authorName: r.authorName,
    authorImage: r.authorImage ?? null,
    body: r.body,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }))
}

export async function addPostComment(
  postId: string,
  body: string,
): Promise<{ ok: true; comment: PostCommentItem } | { ok: false; error: string }> {
  const user = await requireUser()
  await ensurePostInteractionTables()
  const cleanPostId = typeof postId === 'string' ? postId.trim() : ''
  const cleanBody = typeof body === 'string' ? body.trim().slice(0, 1000) : ''
  if (!cleanPostId || !cleanBody) {
    return { ok: false, error: 'Komentar tidak boleh kosong.' }
  }
  const allowed = await canUserInteractWithPost(user.id, cleanPostId)
  if (!allowed) {
    return { ok: false, error: 'Anda tidak memiliki akses untuk mengomentari postingan ini.' }
  }
  try {
    const id = `pcmt_${crypto.randomBytes(8).toString('hex')}`
    const res = await pool.query<{ createdAt: Date | string }>(
      `INSERT INTO "post_comments" ("id", "postId", "userId", "body")
       VALUES ($1, $2, $3, $4)
       RETURNING "createdAt"`,
      [id, cleanPostId, user.id, cleanBody],
    )
    const createdAt = res.rows[0]?.createdAt
    return {
      ok: true,
      comment: {
        id,
        postId: cleanPostId,
        userId: user.id,
        authorName: user.name ?? 'Pengguna',
        authorImage: user.image ?? null,
        body: cleanBody,
        createdAt: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt ?? new Date().toISOString()),
      },
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menyimpan komentar.',
    }
  }
}

export async function deletePostComment(commentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  await ensurePostInteractionTables()
  const cleanId = typeof commentId === 'string' ? commentId.trim() : ''
  if (!cleanId) return { ok: false, error: 'ID komentar tidak valid.' }
  await pool.query(
    `DELETE FROM "post_comments" WHERE "id" = $1 AND "userId" = $2`,
    [cleanId, user.id],
  )
  return { ok: true }
}
