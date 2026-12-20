'use server'

import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

export type IncomingMessageAlert = {
  id: string
  conversationId: string
  senderName: string
  body: string
  createdAt: string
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

    return {
      id: row.id,
      conversationId: row.conversationId,
      senderName: row.senderName ?? 'Pesan Baru',
      body: row.body,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }
  } catch {
    return null
  }
}
