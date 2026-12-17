'use server'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments, conversations, messages, users } from '@/lib/db/schema'
import { and, desc, eq, ilike, inArray, ne, or } from 'drizzle-orm'
import { headers } from 'next/headers'

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user
}

export type InboxChat = {
  id: string
  peerId: string
  peerName: string
  peerImage: string | null
  updatedAt: Date
  lastMessage: { body: string; senderId: string; createdAt: Date } | null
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
  const [peers, recentMessages] = await Promise.all([
    db.select().from(users).where(inArray(users.id, peerIds)),
    db.select().from(messages)
      .where(inArray(messages.conversationId, rows.map((row) => row.id)))
      .orderBy(desc(messages.createdAt))
      .limit(1000),
  ])
  const peerById = new Map(peers.map((peer) => [peer.id, peer]))
  const lastByConversation = new Map<string, (typeof recentMessages)[number]>()
  for (const message of recentMessages) {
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
      updatedAt: row.updatedAt,
      lastMessage: last ? { body: last.body, senderId: last.senderId, createdAt: last.createdAt } : null,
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
    .where(eq(messages.conversationId, conversationId))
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

export async function searchPeople(query: string) {
  const currentUser = await requireUser()
  if (typeof query !== 'string' || query.trim().length < 2) return []
  const term = `%${query.trim().slice(0, 80)}%`
  return db.select({ id: users.id, name: users.name, image: users.image })
    .from(users)
    .where(and(ne(users.id, currentUser.id), ilike(users.name, term)))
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
    if (!ownedFile) throw new Error('Attachment not found')
    file = ownedFile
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
