'use server'

import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { getActivePromotedEntityIds } from '@/app/actions/promotions'
import { attachments, chatGroupMembers, chatGroups, entityInvitations, groupMessages, users } from '@/lib/db/schema'
import { and, desc, eq, gt, ilike, inArray, ne } from 'drizzle-orm'
import { headers } from 'next/headers'

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user
}

function isAdminEmail(email?: string | null): boolean {
  if (!email) return false
  const list = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.trim().toLowerCase())
}

export type GroupSummary = {
  id: string
  name: string
  description: string
  ownerId: string
  avatarUrl: string
  bannerUrl: string
  privacy: string
  updatedAt: Date
  memberCount: number
}

export type GroupMessage = {
  id: string
  groupId: string
  senderId: string
  senderName: string
  senderImage: string | null
  body: string
  createdAt: Date
  readAt: Date | null
  replyTo: { id: string; senderName: string; body: string } | null
  attachment: { id: string; filename: string; contentType: string; byteSize: number } | null
}

export async function getGroups(): Promise<GroupSummary[]> {
  const user = await requireUser()
  const memberships = await db.select({ groupId: chatGroupMembers.groupId })
    .from(chatGroupMembers).where(eq(chatGroupMembers.userId, user.id))
  if (!memberships.length) return []
  const groupIds = memberships.map(({ groupId }) => groupId)
  const [groups, members] = await Promise.all([
    db.select().from(chatGroups).where(inArray(chatGroups.id, groupIds)).orderBy(desc(chatGroups.updatedAt)),
    db.select({ groupId: chatGroupMembers.groupId }).from(chatGroupMembers).where(inArray(chatGroupMembers.groupId, groupIds)),
  ])
  const countByGroup = new Map<string, number>()
  for (const member of members) countByGroup.set(member.groupId, (countByGroup.get(member.groupId) ?? 0) + 1)
  return groups.map((group) => ({ ...group, memberCount: countByGroup.get(group.id) ?? 0 }))
}

export async function createGroup(name: string, description: string, memberIds: string[], privacy: 'public' | 'private' = 'public') {
  const user = await requireUser()
  const cleanName = typeof name === 'string' ? name.trim() : ''
  const cleanDescription = typeof description === 'string' ? description.trim() : ''
  if (cleanName.length < 2 || cleanName.length > 60) throw new Error('Group name must be 2–60 characters')
  if (cleanDescription.length > 240) throw new Error('Description is too long')
  if (!Array.isArray(memberIds) || memberIds.length > 30 || memberIds.some((id) => typeof id !== 'string' || id.length > 100)) {
    throw new Error('Invalid group members')
  }
  const uniqueIds = [...new Set(memberIds)].filter((id) => id !== user.id)
  if (uniqueIds.length < 1) throw new Error('Add at least one person to the group')
  const verifiedMembers = uniqueIds.length
    ? await db.select({ id: users.id }).from(users).where(inArray(users.id, uniqueIds))
    : []
  if (verifiedMembers.length !== uniqueIds.length) throw new Error('One or more contacts could not be added')

  await ensureFeatureTables()
  const groupId = crypto.randomUUID()
  await db.transaction(async (tx) => {
    await tx.insert(chatGroups).values({
      id: groupId,
      name: cleanName,
      description: cleanDescription,
      ownerId: user.id,
      privacy: privacy === 'private' ? 'private' : 'public',
      shareToken: crypto.randomUUID().replace(/-/g, ''),
    })
    await tx.insert(chatGroupMembers).values({
      id: crypto.randomUUID(),
      groupId,
      userId: user.id,
      role: 'owner',
    })
    if (uniqueIds.length > 0) {
      await tx.insert(entityInvitations).values(
        uniqueIds.map((inviteeId) => ({
          id: `inv_${crypto.randomUUID()}`,
          targetType: 'group',
          targetId: groupId,
          inviterId: user.id,
          inviteeId,
          status: 'pending',
        })),
      ).onConflictDoNothing()
    }
  })
  return groupId
}

export async function getGroupMessages(groupId: string): Promise<GroupMessage[]> {
  const user = await requireUser()
  await ensureFeatureTables()
  if (typeof groupId !== 'string' || groupId.length > 100) throw new Error('Invalid group')
  const [membership] = await db.select({ id: chatGroupMembers.id }).from(chatGroupMembers).where(and(
    eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id),
  )).limit(1)
  if (!membership) throw new Error('Group not found')
  await ensureFeatureTables()
  const clearRow = await pool.query<{ clearedAt: Date }>(
    `SELECT "clearedAt" FROM "group_clears" WHERE "userId" = $1 AND "groupId" = $2 LIMIT 1`,
    [user.id, groupId],
  )
  const clearedAt = clearRow.rows[0]?.clearedAt ? new Date(clearRow.rows[0].clearedAt) : null

  await db.update(groupMessages).set({ readAt: new Date() }).where(and(
    eq(groupMessages.groupId, groupId), ne(groupMessages.senderId, user.id),
  ))
  const rows = await db.select({
    id: groupMessages.id,
    groupId: groupMessages.groupId,
    senderId: groupMessages.senderId,
    senderName: users.name,
    senderImage: users.image,
    body: groupMessages.body,
    replyToId: groupMessages.replyToId,
    createdAt: groupMessages.createdAt,
    readAt: groupMessages.readAt,
    attachmentId: attachments.id,
    attachmentName: attachments.filename,
    attachmentType: attachments.contentType,
    attachmentSize: attachments.byteSize,
  })
    .from(groupMessages)
    .innerJoin(users, eq(groupMessages.senderId, users.id))
    .leftJoin(attachments, eq(groupMessages.attachmentId, attachments.id))
    .where(
      clearedAt
        ? and(eq(groupMessages.groupId, groupId), gt(groupMessages.createdAt, clearedAt))
        : eq(groupMessages.groupId, groupId),
    )
    .orderBy(desc(groupMessages.createdAt))
    .limit(100)
  const ordered = rows.reverse()
  const byId = new Map(ordered.map((r) => [r.id, r]))
  const missingReplyIds = Array.from(
    new Set(
      ordered
        .map((r) => r.replyToId)
        .filter((id): id is string => Boolean(id) && !byId.has(id!)),
    ),
  )
  const extraReplies = missingReplyIds.length
    ? await db
        .select({ id: groupMessages.id, senderName: users.name, body: groupMessages.body })
        .from(groupMessages)
        .innerJoin(users, eq(groupMessages.senderId, users.id))
        .where(and(eq(groupMessages.groupId, groupId), inArray(groupMessages.id, missingReplyIds)))
    : []
  const extraMap = new Map(extraReplies.map((r) => [r.id, r]))

  return ordered.map((row) => {
    let replyTo: { id: string; senderName: string; body: string } | null = null
    if (row.replyToId) {
      const target = byId.get(row.replyToId) ?? extraMap.get(row.replyToId)
      if (target) {
        replyTo = { id: target.id, senderName: target.senderName, body: target.body }
      }
    }
    return {
      id: row.id,
      groupId: row.groupId,
      senderId: row.senderId,
      senderName: row.senderName,
      senderImage: row.senderImage ?? null,
      body: row.body,
      createdAt: row.createdAt,
      readAt: row.readAt,
      replyTo,
      attachment: row.attachmentId && row.attachmentName && row.attachmentType
        ? { id: row.attachmentId, filename: row.attachmentName, contentType: row.attachmentType, byteSize: row.attachmentSize ?? 0 }
        : null,
    }
  })
}

export async function getGroupMembers(groupId: string) {
  const user = await requireUser()
  const [membership] = await db.select({ id: chatGroupMembers.id }).from(chatGroupMembers).where(and(
    eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id),
  )).limit(1)
  if (!membership) throw new Error('Group not found')
  return db.select({ id: users.id, name: users.name, image: users.image, role: chatGroupMembers.role })
    .from(chatGroupMembers)
    .innerJoin(users, eq(chatGroupMembers.userId, users.id))
    .where(eq(chatGroupMembers.groupId, groupId))
    .orderBy(chatGroupMembers.joinedAt)
}

export async function getPublicGroupMembers(groupId: string) {
  const user = await requireUser()
  const [group] = await db
    .select({ id: chatGroups.id, privacy: chatGroups.privacy, ownerId: chatGroups.ownerId })
    .from(chatGroups)
    .where(eq(chatGroups.id, groupId))
    .limit(1)
  if (!group) throw new Error('Group not found')
  if (group.privacy === 'private') {
    const [membership] = await db
      .select({ id: chatGroupMembers.id })
      .from(chatGroupMembers)
      .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id)))
      .limit(1)
    if (!membership && group.ownerId !== user.id) {
      throw new Error('Group not found')
    }
  }
  return db
    .select({ id: users.id, name: users.name, image: users.image, role: chatGroupMembers.role })
    .from(chatGroupMembers)
    .innerJoin(users, eq(chatGroupMembers.userId, users.id))
    .where(eq(chatGroupMembers.groupId, groupId))
    .orderBy(chatGroupMembers.joinedAt)
}

export async function sendGroupMessage(groupId: string, body: string, attachmentId?: string, replyToId?: string) {
  const user = await requireUser()
  if (typeof groupId !== 'string' || groupId.length > 100) throw new Error('Invalid group')
  const cleanBody = typeof body === 'string' ? body.trim() : ''
  if ((!cleanBody && !attachmentId) || cleanBody.length > 4000) throw new Error('Message must be up to 4000 characters')
  const [membership] = await db.select({ id: chatGroupMembers.id }).from(chatGroupMembers).where(and(
    eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id),
  )).limit(1)
  if (!membership) throw new Error('Group not found')

  let fileId: string | null = null
  if (attachmentId) {
    if (typeof attachmentId !== 'string' || attachmentId.length > 100) throw new Error('Invalid attachment')
    const [ownedFile] = await db.select({ id: attachments.id }).from(attachments).where(and(
      eq(attachments.id, attachmentId),
      eq(attachments.ownerId, user.id),
    )).limit(1)
    if (!ownedFile) throw new Error('Attachment not found')
    fileId = ownedFile.id
  }

  await ensureFeatureTables()
  let validReplyId: string | null = null
  if (replyToId && typeof replyToId === 'string' && replyToId.length <= 100) {
    const [target] = await db
      .select({ id: groupMessages.id })
      .from(groupMessages)
      .where(and(eq(groupMessages.id, replyToId), eq(groupMessages.groupId, groupId)))
      .limit(1)
    if (target) validReplyId = target.id
  }

  const [message] = await db.insert(groupMessages).values({
    id: crypto.randomUUID(),
    groupId,
    senderId: user.id,
    body: cleanBody || 'Mengirim lampiran',
    attachmentId: fileId,
    replyToId: validReplyId,
  }).returning()
  await db.update(chatGroups).set({ updatedAt: new Date() }).where(eq(chatGroups.id, groupId))
  return message
}

export type GroupSearchResult = {
  id: string
  name: string
  description: string
  privacy: string
  memberCount: number
  isMember: boolean
  pendingInvitationId: string | null
}

export async function searchGroupsByName(query: string): Promise<GroupSearchResult[]> {
  const user = await requireUser()
  await ensureFeatureTables()
  const raw = typeof query === 'string' ? query.trim().slice(0, 80) : ''
  if (raw.length < 2) return []

  const found = await db
    .select()
    .from(chatGroups)
    .where(ilike(chatGroups.name, `%${raw}%`))
    .orderBy(desc(chatGroups.updatedAt))
    .limit(20)
  if (found.length === 0) return []

  const groupIds = found.map((grp) => grp.id)
  const [members, invites] = await Promise.all([
    db.select({ groupId: chatGroupMembers.groupId, userId: chatGroupMembers.userId })
      .from(chatGroupMembers)
      .where(inArray(chatGroupMembers.groupId, groupIds)),
    db.select({ id: entityInvitations.id, targetId: entityInvitations.targetId })
      .from(entityInvitations)
      .where(and(
        eq(entityInvitations.targetType, 'group'),
        eq(entityInvitations.inviteeId, user.id),
        eq(entityInvitations.status, 'pending'),
        inArray(entityInvitations.targetId, groupIds),
      )),
  ])

  const countMap = new Map<string, number>()
  const memberSet = new Set<string>()
  for (const m of members) {
    countMap.set(m.groupId, (countMap.get(m.groupId) ?? 0) + 1)
    if (m.userId === user.id) memberSet.add(m.groupId)
  }
  const inviteMap = new Map(invites.map((i) => [i.targetId, i.id]))

  const isAppAdmin = isAdminEmail(user.email)
  const activePromoGroupIds = await getActivePromotedEntityIds('group')

  return found
    .filter(
      (grp) =>
        isAppAdmin ||
        memberSet.has(grp.id) ||
        inviteMap.has(grp.id) ||
        activePromoGroupIds.has(grp.id),
    )
    .map((grp) => ({
      id: grp.id,
      name: grp.name,
      description: grp.description,
      privacy: grp.privacy,
      memberCount: countMap.get(grp.id) ?? 0,
      isMember: memberSet.has(grp.id),
      pendingInvitationId: inviteMap.get(grp.id) ?? null,
    }))
}

export async function getGroupByShareToken(token: string) {
  const user = await requireUser()
  await ensureFeatureTables()
  const clean = typeof token === 'string' ? token.trim() : ''
  if (!clean) return null

  const [group] = await db.select().from(chatGroups).where(eq(chatGroups.shareToken, clean)).limit(1)
  if (!group) return null

  const [members, [invite]] = await Promise.all([
    db.select({ userId: chatGroupMembers.userId }).from(chatGroupMembers).where(eq(chatGroupMembers.groupId, group.id)),
    db.select({ id: entityInvitations.id }).from(entityInvitations).where(and(
      eq(entityInvitations.targetType, 'group'),
      eq(entityInvitations.targetId, group.id),
      eq(entityInvitations.inviteeId, user.id),
      eq(entityInvitations.status, 'pending'),
    )).limit(1),
  ])

  return {
    id: group.id,
    name: group.name,
    description: group.description,
    category: group.category,
    privacy: group.privacy,
    memberCount: members.length,
    isMember: members.some((m) => m.userId === user.id),
    pendingInvitationId: invite?.id ?? null,
  }
}

export async function clearGroupMessages(groupId: string): Promise<void> {
  const currentUser = await requireUser()
  if (typeof groupId !== 'string' || groupId.length > 100) throw new Error('Invalid group')
  const [group] = await db.select({ id: chatGroups.id, ownerId: chatGroups.ownerId }).from(chatGroups).where(eq(chatGroups.id, groupId)).limit(1)
  if (!group) throw new Error('Grup tidak ditemukan.')
  const [member] = await db.select({ role: chatGroupMembers.role }).from(chatGroupMembers).where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, currentUser.id))).limit(1)
  if (!member && group.ownerId !== currentUser.id) throw new Error('Anda bukan anggota grup ini.')
  await ensureFeatureTables()
  await pool.query(
    `INSERT INTO "group_clears" ("userId", "groupId", "clearedAt")
     VALUES ($1, $2, NOW())
     ON CONFLICT ("userId", "groupId")
     DO UPDATE SET "clearedAt" = NOW()`,
    [currentUser.id, groupId],
  )
}

export async function editGroupMessage(messageId: string, newBody: string): Promise<void> {
  const currentUser = await requireUser()
  const cleanBody = typeof newBody === 'string' ? newBody.trim() : ''
  if (!cleanBody || cleanBody.length > 4000) throw new Error('Pesan tidak boleh kosong.')
  const [existing] = await db.select({ id: groupMessages.id, senderId: groupMessages.senderId }).from(groupMessages).where(eq(groupMessages.id, messageId)).limit(1)
  if (!existing) throw new Error('Pesan tidak ditemukan.')
  if (existing.senderId !== currentUser.id) throw new Error('Hanya pengirim yang dapat mengedit pesan ini.')
  await db.update(groupMessages).set({ body: cleanBody }).where(eq(groupMessages.id, messageId))
}

export async function deleteGroupMessage(messageId: string): Promise<void> {
  const currentUser = await requireUser()
  const [existing] = await db.select({ id: groupMessages.id, groupId: groupMessages.groupId, senderId: groupMessages.senderId }).from(groupMessages).where(eq(groupMessages.id, messageId)).limit(1)
  if (!existing) throw new Error('Pesan tidak ditemukan.')
  if (existing.senderId !== currentUser.id) {
    const [group] = await db.select({ ownerId: chatGroups.ownerId }).from(chatGroups).where(eq(chatGroups.id, existing.groupId)).limit(1)
    const [member] = await db.select({ role: chatGroupMembers.role }).from(chatGroupMembers).where(and(eq(chatGroupMembers.groupId, existing.groupId), eq(chatGroupMembers.userId, currentUser.id))).limit(1)
    const isMod = group?.ownerId === currentUser.id || member?.role === 'owner' || member?.role === 'admin' || member?.role === 'moderator'
    if (!isMod) throw new Error('Tidak memiliki izin menghapus pesan ini.')
  }
  await db.delete(groupMessages).where(eq(groupMessages.id, messageId))
}
