'use server'

import { headers } from 'next/headers'
import { desc, eq, inArray, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { callLogs, chatGroups, users } from '@/lib/db/schema'

export type CallHistoryItem = {
  id: string
  peerId: string
  peerName: string
  peerImage: string | null
  isGroup: boolean
  groupId: string | null
  conversationId: string | null
  callType: 'voice' | 'video'
  direction: 'outgoing' | 'incoming'
  status: 'started' | 'ended' | 'missed'
  durationSeconds: number
  createdAt: string
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return session.user
}

export async function getCallHistory(): Promise<CallHistoryItem[]> {
  const user = await requireUser()

  const rows = await db
    .select()
    .from(callLogs)
    .where(or(eq(callLogs.callerId, user.id), eq(callLogs.calleeId, user.id)))
    .orderBy(desc(callLogs.createdAt))
    .limit(50)

  if (rows.length === 0) return []

  const userIds = new Set<string>()
  const groupIds = new Set<string>()

  for (const row of rows) {
    const outgoing = row.callerId === user.id
    const targetId = outgoing ? row.calleeId : row.callerId
    if (targetId.startsWith('group:')) {
      groupIds.add(targetId.slice('group:'.length))
    } else {
      userIds.add(targetId)
    }
  }

  const userMap = new Map<string, { name: string; image: string | null }>()
  if (userIds.size > 0) {
    const matchedUsers = await db
      .select({ id: users.id, name: users.name, image: users.image })
      .from(users)
      .where(inArray(users.id, Array.from(userIds)))
    for (const u of matchedUsers) {
      userMap.set(u.id, { name: u.name, image: u.image ?? null })
    }
  }

  const groupMap = new Map<string, string>()
  if (groupIds.size > 0) {
    const matchedGroups = await db
      .select({ id: chatGroups.id, name: chatGroups.name })
      .from(chatGroups)
      .where(inArray(chatGroups.id, Array.from(groupIds)))
    for (const g of matchedGroups) {
      groupMap.set(g.id, g.name)
    }
  }

  return rows.map((row) => {
    const outgoing = row.callerId === user.id
    const rawPeerId = outgoing ? row.calleeId : row.callerId
    const isGroup = rawPeerId.startsWith('group:')
    const groupId = isGroup ? rawPeerId.slice('group:'.length) : null
    const peerInfo = isGroup ? undefined : userMap.get(rawPeerId)
    const peerName = isGroup
      ? (groupMap.get(groupId!) ?? 'Grup Cuit Cuit')
      : (peerInfo?.name ?? 'Pengguna Cuit Cuit')

    return {
      id: row.id,
      peerId: rawPeerId,
      peerName,
      peerImage: peerInfo?.image ?? null,
      isGroup,
      groupId,
      conversationId: row.conversationId ?? null,
      callType: row.callType === 'video' ? 'video' : 'voice',
      direction: outgoing ? 'outgoing' : 'incoming',
      status:
        row.status === 'ended'
          ? 'ended'
          : row.status === 'missed'
            ? 'missed'
            : 'started',
      durationSeconds: row.durationSeconds ?? 0,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }
  })
}
