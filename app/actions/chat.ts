'use server'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { conversations, messages, users } from '@/lib/db/schema'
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
  peerEmail: string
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
      peerEmail: peer.email,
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

  return db.select().from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(100)
    .then((rows) => rows.reverse())
}

export async function searchPeople(query: string) {
  const currentUser = await requireUser()
  if (typeof query !== 'string' || query.trim().length < 2) return []
  const term = `%${query.trim().slice(0, 80)}%`
  return db.select({ id: users.id, name: users.name, email: users.email, image: users.image })
    .from(users)
    .where(and(ne(users.id, currentUser.id), or(ilike(users.name, term), ilike(users.email, term))))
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

export async function sendMessage(conversationId: string, body: string): Promise<ChatMessage> {
  const currentUser = await requireUser()
  if (typeof conversationId !== 'string' || conversationId.length > 100) throw new Error('Invalid conversation')
  if (typeof body !== 'string' || body.trim().length === 0 || body.trim().length > 4000) {
    throw new Error('Message must be between 1 and 4000 characters')
  }
  const [conversation] = await db.select({ id: conversations.id }).from(conversations).where(and(
    eq(conversations.id, conversationId),
    or(eq(conversations.participantOneId, currentUser.id), eq(conversations.participantTwoId, currentUser.id)),
  )).limit(1)
  if (!conversation) throw new Error('Conversation not found')

  const [message] = await db.insert(messages).values({
    id: crypto.randomUUID(),
    conversationId,
    senderId: currentUser.id,
    body: body.trim(),
  }).returning()
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId))
  return message
}
