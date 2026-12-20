'use server'

import { headers } from 'next/headers'
import { desc, eq, inArray, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import {
  attachments,
  callLogs,
  chatGroupMembers,
  chatGroups,
  conversations,
  groupMessages,
  messages,
} from '@/lib/db/schema'

export type BackupPayload = {
  exportedAt: string
  userId: string
  userName: string
  conversations: Array<{
    id: string
    participantOneId: string
    participantTwoId: string
    updatedAt: string
  }>
  messages: Array<{
    id: string
    conversationId: string
    senderId: string
    body: string
    attachmentId: string | null
    createdAt: string
  }>
  groups: Array<{
    id: string
    name: string
    description: string
  }>
  groupMessages: Array<{
    id: string
    groupId: string
    senderId: string
    body: string
    attachmentId: string | null
    replyToId: string | null
    createdAt: string
  }>
  callLogs: Array<{
    id: string
    callerId: string
    calleeId: string
    callType: string
    status: string
    durationSeconds: number
    createdAt: string
  }>
  attachments: Array<{
    id: string
    filename: string
    contentType: string
    byteSize: number
  }>
}

export async function exportUserBackupData(): Promise<BackupPayload | null> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return null
  await ensureFeatureTables()
  const userId = session.user.id

  const [convRows, memberships, callRows] = await Promise.all([
    db
      .select()
      .from(conversations)
      .where(or(eq(conversations.participantOneId, userId), eq(conversations.participantTwoId, userId)))
      .orderBy(desc(conversations.updatedAt))
      .limit(200),
    db
      .select({ groupId: chatGroupMembers.groupId })
      .from(chatGroupMembers)
      .where(eq(chatGroupMembers.userId, userId)),
    db
      .select()
      .from(callLogs)
      .where(or(eq(callLogs.callerId, userId), eq(callLogs.calleeId, userId)))
      .orderBy(desc(callLogs.createdAt))
      .limit(200),
  ])

  const convIds = convRows.map((c) => c.id)
  const groupIds = memberships.map((m) => m.groupId)

  const [dmRows, groupRows, grpMsgRows] = await Promise.all([
    convIds.length
      ? db
          .select()
          .from(messages)
          .where(inArray(messages.conversationId, convIds))
          .orderBy(desc(messages.createdAt))
          .limit(2000)
      : [],
    groupIds.length
      ? db.select().from(chatGroups).where(inArray(chatGroups.id, groupIds))
      : [],
    groupIds.length
      ? db
          .select()
          .from(groupMessages)
          .where(inArray(groupMessages.groupId, groupIds))
          .orderBy(desc(groupMessages.createdAt))
          .limit(2000)
      : [],
  ])

  const attachmentIds = Array.from(
    new Set([
      ...dmRows.map((m) => m.attachmentId),
      ...grpMsgRows.map((m) => m.attachmentId),
    ].filter((id): id is string => Boolean(id))),
  )

  const attRows = attachmentIds.length
    ? await db
        .select({
          id: attachments.id,
          filename: attachments.filename,
          contentType: attachments.contentType,
          byteSize: attachments.byteSize,
        })
        .from(attachments)
        .where(inArray(attachments.id, attachmentIds))
    : []

  return {
    exportedAt: new Date().toISOString(),
    userId,
    userName: session.user.name,
    conversations: convRows.map((c) => ({
      id: c.id,
      participantOneId: c.participantOneId,
      participantTwoId: c.participantTwoId,
      updatedAt: c.updatedAt.toISOString(),
    })),
    messages: dmRows.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      body: m.body,
      attachmentId: m.attachmentId,
      createdAt: m.createdAt.toISOString(),
    })),
    groups: groupRows.map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
    })),
    groupMessages: grpMsgRows.map((m) => ({
      id: m.id,
      groupId: m.groupId,
      senderId: m.senderId,
      body: m.body,
      attachmentId: m.attachmentId,
      replyToId: m.replyToId,
      createdAt: m.createdAt.toISOString(),
    })),
    callLogs: callRows.map((c) => ({
      id: c.id,
      callerId: c.callerId,
      calleeId: c.calleeId,
      callType: c.callType,
      status: c.status,
      durationSeconds: c.durationSeconds,
      createdAt: c.createdAt.toISOString(),
    })),
    attachments: attRows,
  }
}
