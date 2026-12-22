'use server'

import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

export type IncomingMessageAlert = {
  id: string
  conversationId: string
  senderName: string
  body: string
  isReply: boolean
  isMention: boolean
  createdAt: string
}

export type IncomingGroupAlert = {
  id: string
  groupId: string
  groupName: string
  senderName: string
  body: string
  isReply: boolean
  isMention: boolean
  createdAt: string
}

export type IncomingCommentAlert = {
  id: string
  postId: string
  pageSlug: string | null
  pageName: string | null
  commenterName: string
  body: string
  isMention: boolean
  createdAt: string
}

async function getUserMentionTokens(userId: string, fallbackName?: string | null): Promise<string[]> {
  const tokens = new Set<string>()
  if (fallbackName && fallbackName.trim()) {
    tokens.add(fallbackName.trim().toLowerCase())
    const first = fallbackName.trim().split(/\s+/)[0]
    if (first && first.length >= 2) tokens.add(first.toLowerCase())
  }
  try {
    const res = await pool.query<{ username: string | null }>(
      `SELECT "username" FROM "user_settings" WHERE "userId" = $1 LIMIT 1`,
      [userId],
    )
    const uname = res.rows[0]?.username?.trim()
    if (uname) tokens.add(uname.toLowerCase())
  } catch {
    // Ignore if username column or table doesn't exist
  }
  return Array.from(tokens)
}

function bodyMentionsUser(body: string, tokens: string[]): boolean {
  const lower = (body || '').toLowerCase()
  if (!lower.includes('@')) return false
  return tokens.some((tok) => tok && lower.includes(`@${tok}`))
}

export async function getLatestIncomingMessageAlert(): Promise<IncomingMessageAlert | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return null

    const result = await pool.query<{
      id: string
      conversationId: string
      senderName: string | null
      body: string
      createdAt: Date | string
    }>(
      `SELECT m."id", m."conversationId", u."name" AS "senderName", m."body", m."createdAt"
       FROM "messages" m
       INNER JOIN "conversations" c ON c."id" = m."conversationId"
       LEFT JOIN "user" u ON u."id" = m."senderId"
       LEFT JOIN "muted_threads" mt
         ON mt."userId" = $1
        AND mt."threadType" = 'conversation'
        AND mt."threadId" = m."conversationId"
       WHERE (c."participantOneId" = $1 OR c."participantTwoId" = $1)
         AND m."senderId" <> $1
         AND mt."id" IS NULL
       ORDER BY m."createdAt" DESC
       LIMIT 1`,
      [userId],
    )

    const row = result.rows[0]
    if (!row) return null

    const tokens = await getUserMentionTokens(userId, session.user.name)
    const body = row.body || ''
    const isReply = body.startsWith('> ') || body.startsWith('[[REPLY') || body.startsWith('↩')
    const isMention = bodyMentionsUser(body, tokens)

    return {
      id: row.id,
      conversationId: row.conversationId,
      senderName: row.senderName ?? 'Pesan Baru',
      body,
      isReply,
      isMention,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }
  } catch {
    return null
  }
}

export async function getLatestIncomingGroupAlert(): Promise<IncomingGroupAlert | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return null

    const result = await pool.query<{
      id: string
      groupId: string
      groupName: string | null
      senderName: string | null
      body: string
      replyToSenderId: string | null
      hasReply: boolean
      createdAt: Date | string
    }>(
      `SELECT
         gm."id",
         gm."groupId",
         g."name" AS "groupName",
         u."name" AS "senderName",
         gm."body",
         (gm."replyToId" IS NOT NULL) AS "hasReply",
         replied."senderId" AS "replyToSenderId",
         gm."createdAt"
       FROM "group_messages" gm
       INNER JOIN "chat_group_members" cgm
         ON cgm."groupId" = gm."groupId" AND cgm."userId" = $1
       INNER JOIN "chat_groups" g ON g."id" = gm."groupId"
       LEFT JOIN "user" u ON u."id" = gm."senderId"
       LEFT JOIN "group_messages" replied ON replied."id" = gm."replyToId"
       LEFT JOIN "muted_threads" mt
         ON mt."userId" = $1
        AND mt."threadType" = 'group'
        AND mt."threadId" = gm."groupId"
       WHERE gm."senderId" <> $1
         AND mt."id" IS NULL
         AND COALESCE(cgm."isMuted", false) = false
       ORDER BY gm."createdAt" DESC
       LIMIT 1`,
      [userId],
    )

    const row = result.rows[0]
    if (!row) return null

    const tokens = await getUserMentionTokens(userId, session.user.name)
    const body = row.body || ''
    const isReply = Boolean(row.hasReply && row.replyToSenderId === userId)
    const isMention = bodyMentionsUser(body, tokens)

    return {
      id: row.id,
      groupId: row.groupId,
      groupName: row.groupName ?? 'Grup',
      senderName: row.senderName ?? 'Anggota',
      body,
      isReply,
      isMention,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }
  } catch {
    return null
  }
}

export async function getLatestIncomingCommentAlert(): Promise<IncomingCommentAlert | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return null

    const tokens = await getUserMentionTokens(userId, session.user.name)

    const result = await pool.query<{
      id: string
      postId: string
      pageSlug: string | null
      pageName: string | null
      commenterName: string | null
      body: string
      postAuthorId: string
      pageOwnerId: string | null
      createdAt: Date | string
    }>(
      `SELECT
         c."id",
         c."postId",
         cp."slug" AS "pageSlug",
         cp."name" AS "pageName",
         u."name" AS "commenterName",
         c."body",
         p."authorId" AS "postAuthorId",
         cp."ownerId" AS "pageOwnerId",
         c."createdAt"
       FROM "post_comments" c
       INNER JOIN "posts" p ON p."id" = c."postId"
       LEFT JOIN "community_pages" cp ON cp."id" = p."pageId"
       LEFT JOIN "user" u ON u."id" = c."userId"
       WHERE c."userId" <> $1
         AND (
           p."authorId" = $1
           OR cp."ownerId" = $1
           OR c."body" LIKE '%@%'
         )
       ORDER BY c."createdAt" DESC
       LIMIT 10`,
      [userId],
    )

    for (const row of result.rows) {
      const isMention = bodyMentionsUser(row.body || '', tokens)
      const isOwnPostOrPage = row.postAuthorId === userId || row.pageOwnerId === userId
      if (!isOwnPostOrPage && !isMention) continue
      return {
        id: row.id,
        postId: row.postId,
        pageSlug: row.pageSlug ?? null,
        pageName: row.pageName ?? null,
        commenterName: row.commenterName ?? 'Pengguna',
        body: row.body,
        isMention,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : String(row.createdAt),
      }
    }

    return null
  } catch {
    return null
  }
}
