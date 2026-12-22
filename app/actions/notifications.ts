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

export type IncomingWalletAlert = {
  id: string
  key: string
  source: 'wallet' | 'coin'
  txType: 'deposit' | 'withdraw' | 'deposit_coin' | 'withdraw_coin'
  status: string
  title: string
  body: string
  createdAt: string
}

export type IncomingGiftAlert = {
  id: string
  senderName: string
  giftLabel: string
  amount: number
  note: string
  source: 'wallet' | 'coin'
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

function extractGiftLabel(note: string): string {
  const cleaned = (note || '').trim()
  if (!cleaned) return 'Gift'
  const idx = cleaned.indexOf(' dari ')
  if (idx > 0) return cleaned.slice(0, idx).trim()
  return 'Gift'
}

export async function getLatestIncomingGiftAlert(): Promise<IncomingGiftAlert | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return null

    const candidates: IncomingGiftAlert[] = []

    try {
      const wRes = await pool.query<{
        id: string
        amount: number
        note: string
        senderName: string | null
        createdAt: Date | string
      }>(
        `SELECT
           wt."id",
           wt."amount",
           wt."note",
           u."name" AS "senderName",
           wt."createdAt"
         FROM "wallet_transactions" wt
         LEFT JOIN "user" u ON u."id" = wt."referenceId"
         WHERE wt."userId" = $1
           AND wt."type" = 'gift_in'
           AND wt."status" = 'completed'
         ORDER BY wt."createdAt" DESC
         LIMIT 1`,
        [userId],
      )
      const row = wRes.rows[0]
      if (row) {
        candidates.push({
          id: `wtx:${row.id}`,
          senderName: row.senderName?.trim() || 'Seseorang',
          giftLabel: extractGiftLabel(row.note),
          amount: Math.abs(Number(row.amount) || 0),
          note: row.note || '',
          source: 'wallet',
          createdAt:
            row.createdAt instanceof Date
              ? row.createdAt.toISOString()
              : String(row.createdAt),
        })
      }
    } catch {
      // Ignore if wallet_transactions table is unavailable
    }

    try {
      const cRes = await pool.query<{
        id: string
        packageName: string
        coins: number
        destination: string
        note: string
        createdAt: Date | string
      }>(
        `SELECT
           ct."id",
           ct."packageName",
           ct."coins",
           ct."destination",
           ct."note",
           ct."createdAt"
         FROM "coin_transactions" ct
         WHERE ct."userId" = $1
           AND ct."type" = 'gift_coin_in'
           AND ct."status" = 'completed'
         ORDER BY ct."createdAt" DESC
         LIMIT 1`,
        [userId],
      )
      const row = cRes.rows[0]
      if (row) {
        candidates.push({
          id: `ctx:${row.id}`,
          senderName: row.destination?.trim() || 'Seseorang',
          giftLabel: row.packageName?.trim() || 'Gift Koin',
          amount: Math.abs(Number(row.coins) || 0),
          note: row.note || '',
          source: 'coin',
          createdAt:
            row.createdAt instanceof Date
              ? row.createdAt.toISOString()
              : String(row.createdAt),
        })
      }
    } catch {
      // Ignore if coin_transactions table is unavailable
    }

    if (candidates.length === 0) return null
    candidates.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    return candidates[0]
  } catch {
    return null
  }
}

function formatIdrPlain(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.abs(Number(amount) || 0))
}

function buildWalletAlertTitle(
  txType: 'deposit' | 'withdraw' | 'deposit_coin' | 'withdraw_coin',
  status: string,
): string {
  const s = (status || '').toLowerCase()
  const isDeposit = txType === 'deposit' || txType === 'deposit_coin'
  const isCoin = txType === 'deposit_coin' || txType === 'withdraw_coin'
  const subject = isDeposit ? (isCoin ? 'Deposit Koin' : 'Deposit Saldo') : (isCoin ? 'Penarikan Koin' : 'Penarikan Saldo')

  if (s === 'completed' || s === 'approved' || s === 'success') return `${subject} Selesai`
  if (s === 'rejected' || s === 'cancelled' || s === 'canceled' || s === 'failed') return `${subject} Ditolak / Batal`
  if (s === 'awaiting_payment') return `${subject} Menunggu Pembayaran`
  return `${subject} Sedang Diproses`
}

export async function getLatestWalletAlerts(): Promise<IncomingWalletAlert[]> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return []

    const alerts: IncomingWalletAlert[] = []

    try {
      const wRes = await pool.query<{
        id: string
        type: string
        amount: number
        status: string
        method: string
        note: string
        createdAt: Date | string
      }>(
        `SELECT "id", "type", "amount", "status", "method", "note", "createdAt"
         FROM "wallet_transactions"
         WHERE "userId" = $1
           AND "type" IN ('deposit', 'withdraw')
         ORDER BY "createdAt" DESC
         LIMIT 10`,
        [userId],
      )
      for (const row of wRes.rows) {
        const txType = row.type === 'withdraw' ? 'withdraw' : 'deposit'
        const status = (row.status || 'pending').toLowerCase()
        const methodPart = row.method?.trim() ? ` · ${row.method.trim()}` : ''
        alerts.push({
          id: `wallet:${row.id}`,
          key: `wallet:${row.id}:${status}`,
          source: 'wallet',
          txType,
          status,
          title: buildWalletAlertTitle(txType, status),
          body: `${formatIdrPlain(row.amount)}${methodPart}`,
          createdAt:
            row.createdAt instanceof Date
              ? row.createdAt.toISOString()
              : String(row.createdAt),
        })
      }
    } catch {
      // Ignore if wallet_transactions table is unavailable
    }

    try {
      const cRes = await pool.query<{
        id: string
        type: string
        coins: number
        amountIdr: number
        status: string
        method: string
        createdAt: Date | string
        processedAt: Date | string | null
      }>(
        `SELECT "id", "type", "coins", "amountIdr", "status", "method", "createdAt", "processedAt"
         FROM "coin_transactions"
         WHERE "userId" = $1
           AND "type" IN ('deposit_coin', 'withdraw_coin')
         ORDER BY COALESCE("processedAt", "createdAt") DESC
         LIMIT 10`,
        [userId],
      )
      for (const row of cRes.rows) {
        const txType = row.type === 'withdraw_coin' ? 'withdraw_coin' : 'deposit_coin'
        const status = (row.status || 'pending').toLowerCase()
        const coinsText = `${Math.abs(Number(row.coins) || 0).toLocaleString('id-ID')} Koin`
        const idrPart = Number(row.amountIdr) > 0 ? ` (${formatIdrPlain(row.amountIdr)})` : ''
        const methodPart = row.method?.trim() ? ` · ${row.method.trim()}` : ''
        const ts = row.processedAt || row.createdAt
        alerts.push({
          id: `coin:${row.id}`,
          key: `coin:${row.id}:${status}`,
          source: 'coin',
          txType,
          status,
          title: buildWalletAlertTitle(txType, status),
          body: `${coinsText}${idrPart}${methodPart}`,
          createdAt: ts instanceof Date ? ts.toISOString() : String(ts),
        })
      }
    } catch {
      // Ignore if coin_transactions table is unavailable
    }

    alerts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    return alerts.slice(0, 12)
  } catch {
    return []
  }
}
