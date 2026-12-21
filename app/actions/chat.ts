'use server'

import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { attachments, conversations, messages, sessions, users, userSettings } from '@/lib/db/schema'
import { and, desc, eq, gt, inArray, ne, or, sql, type SQL } from 'drizzle-orm'
import { headers } from 'next/headers'

const ONLINE_WINDOW_MS = 5 * 60 * 1000 // 5 minutes

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  // Mark current session as recently active (non-blocking)
  void db
    .update(sessions)
    .set({ updatedAt: new Date() })
    .where(and(eq(sessions.userId, session.user.id), gt(sessions.expiresAt, new Date())))
    .catch(() => undefined)
  return session.user
}

export type InboxChat = {
  id: string
  peerId: string
  peerName: string
  peerImage: string | null
  peerOnline: boolean
  updatedAt: Date
  lastMessage: { body: string; senderId: string; createdAt: Date; readAt: Date | null } | null
}

export type ChatMessage = {
  id: string
  conversationId: string
  senderId: string
  body: string
  createdAt: Date
  readAt: Date | null
  attachment: { id: string; filename: string; contentType: string; byteSize: number } | null
}

export async function getInboxData(): Promise<InboxChat[]> {
  const currentUser = await requireUser()
  const rows = await db
    .select()
    .from(conversations)
    .where(or(eq(conversations.participantOneId, currentUser.id), eq(conversations.participantTwoId, currentUser.id)))
    .orderBy(desc(conversations.updatedAt))
    .limit(100)

  if (rows.length === 0) return []

  const peerIds = rows.map((row) => row.participantOneId === currentUser.id ? row.participantTwoId : row.participantOneId)
  const now = new Date()
  await ensureFeatureTables()
  const convIds = rows.map((row) => row.id)
  const [peers, recentMessages, activeSessions, clearsRes] = await Promise.all([
    db.select().from(users).where(inArray(users.id, peerIds)),
    db.select().from(messages)
      .where(inArray(messages.conversationId, convIds))
      .orderBy(desc(messages.createdAt))
      .limit(1000),
    db.select({ userId: sessions.userId, updatedAt: sessions.updatedAt })
      .from(sessions)
      .where(and(inArray(sessions.userId, peerIds), gt(sessions.expiresAt, now))),
    pool.query<{ conversationId: string; clearedAt: Date }>(
      `SELECT "conversationId", "clearedAt" FROM "conversation_clears" WHERE "userId" = $1`,
      [currentUser.id],
    ),
  ])
  const clearedAtByConv = new Map<string, number>()
  for (const cl of clearsRes.rows) {
    clearedAtByConv.set(cl.conversationId, new Date(cl.clearedAt).getTime())
  }
  const peerById = new Map(peers.map((peer) => [peer.id, peer]))
  const onlineCutoff = now.getTime() - ONLINE_WINDOW_MS
  const onlinePeerIds = new Set<string>()
  for (const s of activeSessions) {
    if (s.updatedAt && new Date(s.updatedAt).getTime() >= onlineCutoff) {
      onlinePeerIds.add(s.userId)
    }
  }
  const lastByConversation = new Map<string, (typeof recentMessages)[number]>()
  for (const message of recentMessages) {
    const clearedMs = clearedAtByConv.get(message.conversationId)
    if (clearedMs && new Date(message.createdAt).getTime() <= clearedMs) continue
    if (!lastByConversation.has(message.conversationId)) lastByConversation.set(message.conversationId, message)
  }

  return rows.flatMap((row) => {
    const peerId = row.participantOneId === currentUser.id ? row.participantTwoId : row.participantOneId
    const peer = peerById.get(peerId)
    if (!peer) return []
    const last = lastByConversation.get(row.id)
    return [{
      id: row.id,
      peerId,
      peerName: peer.name,
      peerImage: peer.image,
      peerOnline: onlinePeerIds.has(peerId),
      updatedAt: row.updatedAt,
      lastMessage: last
        ? { body: last.body, senderId: last.senderId, createdAt: last.createdAt, readAt: last.readAt ?? null }
        : null,
    }]
  })
}

export async function getMessages(conversationId: string): Promise<ChatMessage[]> {
  const currentUser = await requireUser()
  if (typeof conversationId !== 'string' || conversationId.length > 100) throw new Error('Invalid conversation')
  const [conversation] = await db.select({ id: conversations.id })
    .from(conversations)
    .where(and(
      eq(conversations.id, conversationId),
      or(eq(conversations.participantOneId, currentUser.id), eq(conversations.participantTwoId, currentUser.id)),
    ))
    .limit(1)
  if (!conversation) throw new Error('Conversation not found')

  await ensureFeatureTables()
  const clearRow = await pool.query<{ clearedAt: Date }>(
    `SELECT "clearedAt" FROM "conversation_clears" WHERE "userId" = $1 AND "conversationId" = $2 LIMIT 1`,
    [currentUser.id, conversationId],
  )
  const clearedAt = clearRow.rows[0]?.clearedAt ? new Date(clearRow.rows[0].clearedAt) : null

  await db.update(messages).set({ readAt: new Date() }).where(and(
    eq(messages.conversationId, conversationId),
    ne(messages.senderId, currentUser.id),
  ))

  const rows = await db.select({
    id: messages.id,
    conversationId: messages.conversationId,
    senderId: messages.senderId,
    body: messages.body,
    createdAt: messages.createdAt,
    readAt: messages.readAt,
    attachmentId: attachments.id,
    attachmentName: attachments.filename,
    attachmentType: attachments.contentType,
    attachmentSize: attachments.byteSize,
  })
    .from(messages)
    .leftJoin(attachments, eq(messages.attachmentId, attachments.id))
    .where(
      clearedAt
        ? and(eq(messages.conversationId, conversationId), gt(messages.createdAt, clearedAt))
        : eq(messages.conversationId, conversationId),
    )
    .orderBy(desc(messages.createdAt))
    .limit(100)
  return rows.reverse().map((row) => ({
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    body: row.body,
    createdAt: row.createdAt,
    readAt: row.readAt,
    attachment: row.attachmentId && row.attachmentName && row.attachmentType
      ? { id: row.attachmentId, filename: row.attachmentName, contentType: row.attachmentType, byteSize: row.attachmentSize ?? 0 }
      : null,
  }))
}

function buildPhoneCandidates(raw: string): string[] {
  const cleaned = raw.replace(/[^\d+]/g, '').slice(0, 30)
  const digitsOnly = cleaned.replace(/\D/g, '')
  if (digitsOnly.length < 6) return []

  const candidates = new Set<string>([cleaned, digitsOnly])
  if (cleaned.startsWith('+62')) {
    const rest = cleaned.slice(3)
    if (rest) {
      candidates.add(`0${rest}`)
      candidates.add(`62${rest}`)
    }
  } else if (cleaned.startsWith('62')) {
    const rest = cleaned.slice(2)
    if (rest) {
      candidates.add(`0${rest}`)
      candidates.add(`+62${rest}`)
    }
  } else if (cleaned.startsWith('0')) {
    const rest = cleaned.slice(1)
    if (rest) {
      candidates.add(`62${rest}`)
      candidates.add(`+62${rest}`)
    }
  }

  return Array.from(candidates).filter(Boolean)
}

export async function searchPeople(query: string) {
  const currentUser = await requireUser()
  if (typeof query !== 'string') return []
  const raw = query.trim().slice(0, 160)
  if (!raw) return []

  await ensureFeatureTables()

  const conditions: SQL[] = []
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)
  if (isEmail) {
    conditions.push(eq(sql`lower(${users.email})`, raw.toLowerCase()))
  }

  const phoneCandidates = buildPhoneCandidates(raw)
  if (phoneCandidates.length > 0 && !isEmail) {
    conditions.push(
      and(
        ne(userSettings.phone, ''),
        inArray(userSettings.phone, phoneCandidates),
      )!,
    )
  }

  if (conditions.length === 0) return []

  return db
    .select({ id: users.id, name: users.name, image: users.image })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(ne(users.id, currentUser.id), or(...conditions)))
    .limit(10)
}

export async function startConversation(peerId: string): Promise<string> {
  const currentUser = await requireUser()
  if (typeof peerId !== 'string' || peerId.length > 100 || peerId === currentUser.id) throw new Error('Invalid contact')
  const [peer] = await db.select({ id: users.id }).from(users).where(eq(users.id, peerId)).limit(1)
  if (!peer) throw new Error('Contact not found')
  const [participantOneId, participantTwoId] = [currentUser.id, peerId].sort()
  const [created] = await db.insert(conversations).values({
    id: crypto.randomUUID(),
    participantOneId,
    participantTwoId,
  }).onConflictDoNothing().returning({ id: conversations.id })
  if (created) return created.id
  const [existing] = await db.select({ id: conversations.id }).from(conversations).where(and(
    eq(conversations.participantOneId, participantOneId),
    eq(conversations.participantTwoId, participantTwoId),
  )).limit(1)
  if (!existing) throw new Error('Unable to open conversation')
  return existing.id
}

export async function sendMessage(conversationId: string, body: string, attachmentId?: string): Promise<ChatMessage> {
  const currentUser = await requireUser()
  if (typeof conversationId !== 'string' || conversationId.length > 100) throw new Error('Invalid conversation')
  const cleanBody = typeof body === 'string' ? body.trim() : ''
  if ((!cleanBody && !attachmentId) || cleanBody.length > 4000) throw new Error('Message must be up to 4000 characters')
  const [conversation] = await db.select({ id: conversations.id }).from(conversations).where(and(
    eq(conversations.id, conversationId),
    or(eq(conversations.participantOneId, currentUser.id), eq(conversations.participantTwoId, currentUser.id)),
  )).limit(1)
  if (!conversation) throw new Error('Conversation not found')

  let file = null
  if (attachmentId) {
    if (typeof attachmentId !== 'string' || attachmentId.length > 100) throw new Error('Invalid attachment')
    const [ownedFile] = await db.select({
      id: attachments.id,
      filename: attachments.filename,
      contentType: attachments.contentType,
      byteSize: attachments.byteSize,
    }).from(attachments).where(and(
      eq(attachments.id, attachmentId),
      eq(attachments.ownerId, currentUser.id),
    )).limit(1)
    if (ownedFile) {
      file = ownedFile
    } else {
      const [sharedFile] = await db.select({
        id: attachments.id,
        filename: attachments.filename,
        contentType: attachments.contentType,
        byteSize: attachments.byteSize,
      })
        .from(attachments)
        .innerJoin(messages, eq(messages.attachmentId, attachments.id))
        .innerJoin(conversations, eq(messages.conversationId, conversations.id))
        .where(and(
          eq(attachments.id, attachmentId),
          or(eq(conversations.participantOneId, currentUser.id), eq(conversations.participantTwoId, currentUser.id)),
        ))
        .limit(1)
      if (!sharedFile) throw new Error('Attachment not found')
      file = sharedFile
    }
  }

  const [message] = await db.insert(messages).values({
    id: crypto.randomUUID(),
    conversationId,
    senderId: currentUser.id,
    body: cleanBody || `Lampiran: ${file?.filename ?? 'file'}`,
    attachmentId: file?.id ?? null,
  }).returning()
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId))
  return { ...message, attachment: file }
}

export async function editMessage(messageId: string, newBody: string): Promise<void> {
  const currentUser = await requireUser()
  if (typeof messageId !== 'string' || messageId.length > 100) throw new Error('Invalid message')
  const cleanBody = typeof newBody === 'string' ? newBody.trim() : ''
  if (!cleanBody || cleanBody.length > 4000) throw new Error('Pesan tidak boleh kosong (maks. 4000 karakter).')
  const [existing] = await db
    .select({ id: messages.id, senderId: messages.senderId })
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1)
  if (!existing) throw new Error('Pesan tidak ditemukan.')
  if (existing.senderId !== currentUser.id) throw new Error('Hanya pengirim yang dapat mengedit pesan ini.')
  await db.update(messages).set({ body: cleanBody }).where(eq(messages.id, messageId))
}

export async function deleteMessage(messageId: string): Promise<void> {
  const currentUser = await requireUser()
  if (typeof messageId !== 'string' || messageId.length > 100) throw new Error('Invalid message')
  const [existing] = await db
    .select({ id: messages.id, senderId: messages.senderId })
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1)
  if (!existing) throw new Error('Pesan tidak ditemukan.')
  if (existing.senderId !== currentUser.id) throw new Error('Hanya pengirim yang dapat menghapus pesan ini.')
  await db.delete(messages).where(eq(messages.id, messageId))
}

export async function clearConversationMessages(conversationId: string): Promise<void> {
  const currentUser = await requireUser()
  if (typeof conversationId !== 'string' || conversationId.length > 100) throw new Error('Invalid conversation')
  const [conversation] = await db.select({ id: conversations.id }).from(conversations).where(and(
    eq(conversations.id, conversationId),
    or(eq(conversations.participantOneId, currentUser.id), eq(conversations.participantTwoId, currentUser.id)),
  )).limit(1)
  if (!conversation) throw new Error('Percakapan tidak ditemukan.')
  await ensureFeatureTables()
  await pool.query(
    `INSERT INTO "conversation_clears" ("userId", "conversationId", "clearedAt")
     VALUES ($1, $2, NOW())
     ON CONFLICT ("userId", "conversationId")
     DO UPDATE SET "clearedAt" = NOW()`,
    [currentUser.id, conversationId],
  )
}

export async function getBlockedUserIds(): Promise<string[]> {
  const currentUser = await requireUser()
  await ensureFeatureTables()
  const res = await pool.query<{ blockedId: string }>(
    `SELECT "blockedId" FROM "blocked_users" WHERE "blockerId" = $1`,
    [currentUser.id],
  )
  return res.rows.map((r) => r.blockedId)
}

export async function toggleBlockUser(targetUserId: string): Promise<{ blocked: boolean }> {
  const currentUser = await requireUser()
  if (typeof targetUserId !== 'string' || !targetUserId || targetUserId === currentUser.id) {
    throw new Error('Pengguna tidak valid.')
  }
  await ensureFeatureTables()
  const existing = await pool.query<{ blockedId: string }>(
    `SELECT "blockedId" FROM "blocked_users" WHERE "blockerId" = $1 AND "blockedId" = $2 LIMIT 1`,
    [currentUser.id, targetUserId],
  )
  if (existing.rows.length > 0) {
    await pool.query(
      `DELETE FROM "blocked_users" WHERE "blockerId" = $1 AND "blockedId" = $2`,
      [currentUser.id, targetUserId],
    )
    return { blocked: false }
  }
  await pool.query(
    `INSERT INTO "blocked_users" ("blockerId", "blockedId") VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [currentUser.id, targetUserId],
  )
  return { blocked: true }
}
