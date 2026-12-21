'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, desc, eq, inArray, ne, or, sql, type SQL } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import {
  chatGroupMembers,
  chatGroups,
  communityPages,
  entityInvitations,
  pageFollows,
  users,
  userSettings,
} from '@/lib/db/schema'

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  await ensureFeatureTables()
  return session.user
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

async function findUserByEmailOrPhone(rawInput: string, excludeUserId: string) {
  const raw = rawInput.trim().slice(0, 160)
  if (!raw) throw new Error('Masukkan email atau nomor HP pengguna.')

  const conditions: SQL[] = []
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)
  if (isEmail) {
    conditions.push(eq(sql`lower(${users.email})`, raw.toLowerCase()))
  } else {
    const phoneCandidates = buildPhoneCandidates(raw)
    if (phoneCandidates.length > 0) {
      conditions.push(
        and(ne(userSettings.phone, ''), inArray(userSettings.phone, phoneCandidates))!,
      )
    }
  }

  if (conditions.length === 0) {
    throw new Error('Gunakan email lengkap atau nomor HP yang valid.')
  }

  const [found] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(ne(users.id, excludeUserId), or(...conditions)))
    .limit(1)

  if (!found) {
    throw new Error('Pengguna dengan email atau nomor HP tersebut tidak ditemukan.')
  }
  return found
}

export type InvitationItem = {
  id: string
  targetType: 'group' | 'page'
  targetId: string
  targetName: string
  targetSlug: string | null
  targetDescription: string
  inviterName: string
  createdAt: Date
}

export async function getMyInvitations(targetType?: 'group' | 'page'): Promise<InvitationItem[]> {
  const user = await requireUser()
  const rows = await db
    .select()
    .from(entityInvitations)
    .where(
      targetType
        ? and(
            eq(entityInvitations.inviteeId, user.id),
            eq(entityInvitations.status, 'pending'),
            eq(entityInvitations.targetType, targetType),
          )
        : and(eq(entityInvitations.inviteeId, user.id), eq(entityInvitations.status, 'pending')),
    )
    .orderBy(desc(entityInvitations.createdAt))
    .limit(50)

  if (rows.length === 0) return []

  const groupIds = rows.filter((r) => r.targetType === 'group').map((r) => r.targetId)
  const pageIds = rows.filter((r) => r.targetType === 'page').map((r) => r.targetId)
  const inviterIds = Array.from(new Set(rows.map((r) => r.inviterId)))

  const [groups, pages, inviters] = await Promise.all([
    groupIds.length ? db.select().from(chatGroups).where(inArray(chatGroups.id, groupIds)) : [],
    pageIds.length ? db.select().from(communityPages).where(inArray(communityPages.id, pageIds)) : [],
    inviterIds.length ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, inviterIds)) : [],
  ])

  const groupMap = new Map(groups.map((g) => [g.id, g]))
  const pageMap = new Map(pages.map((p) => [p.id, p]))
  const inviterMap = new Map(inviters.map((u) => [u.id, u.name]))

  return rows.flatMap((row): InvitationItem[] => {
    if (row.targetType === 'group') {
      const g = groupMap.get(row.targetId)
      if (!g) return []
      return [{
        id: row.id,
        targetType: 'group' as const,
        targetId: row.targetId,
        targetName: g.name,
        targetSlug: null,
        targetDescription: g.description,
        inviterName: inviterMap.get(row.inviterId) ?? 'Pengguna',
        createdAt: row.createdAt,
      }]
    }
    const p = pageMap.get(row.targetId)
    if (!p) return []
    return [{
      id: row.id,
      targetType: 'page' as const,
      targetId: row.targetId,
      targetName: p.name,
      targetSlug: p.slug,
      targetDescription: p.description,
      inviterName: inviterMap.get(row.inviterId) ?? 'Pengguna',
      createdAt: row.createdAt,
    }]
  })
}

export async function inviteUserToGroup(groupId: string, identifier: string) {
  const user = await requireUser()
  const [group] = await db.select().from(chatGroups).where(eq(chatGroups.id, groupId)).limit(1)
  if (!group || group.ownerId !== user.id) {
    throw new Error('Hanya pemilik grup yang dapat mengirim undangan.')
  }

  const invitee = await findUserByEmailOrPhone(identifier, user.id)
  const [alreadyMember] = await db
    .select({ id: chatGroupMembers.id })
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, invitee.id)))
    .limit(1)
  if (alreadyMember) {
    throw new Error(`${invitee.name} sudah menjadi anggota grup ini.`)
  }

  await db
    .insert(entityInvitations)
    .values({
      id: `inv_${crypto.randomUUID()}`,
      targetType: 'group',
      targetId: groupId,
      inviterId: user.id,
      inviteeId: invitee.id,
      status: 'pending',
    })
    .onConflictDoUpdate({
      target: [entityInvitations.targetType, entityInvitations.targetId, entityInvitations.inviteeId],
      set: { status: 'pending', inviterId: user.id, updatedAt: new Date() },
    })

  return { ok: true, inviteeName: invitee.name }
}

export async function inviteUserToPage(pageId: string, identifier: string) {
  const user = await requireUser()
  const [page] = await db.select().from(communityPages).where(eq(communityPages.id, pageId)).limit(1)
  if (!page || page.ownerId !== user.id) {
    throw new Error('Hanya pemilik halaman yang dapat mengirim undangan.')
  }

  const invitee = await findUserByEmailOrPhone(identifier, user.id)
  const [alreadyFollows] = await db
    .select({ id: pageFollows.id })
    .from(pageFollows)
    .where(and(eq(pageFollows.pageId, pageId), eq(pageFollows.userId, invitee.id)))
    .limit(1)
  if (alreadyFollows) {
    throw new Error(`${invitee.name} sudah mengikuti halaman ini.`)
  }

  await db
    .insert(entityInvitations)
    .values({
      id: `inv_${crypto.randomUUID()}`,
      targetType: 'page',
      targetId: pageId,
      inviterId: user.id,
      inviteeId: invitee.id,
      status: 'pending',
    })
    .onConflictDoUpdate({
      target: [entityInvitations.targetType, entityInvitations.targetId, entityInvitations.inviteeId],
      set: { status: 'pending', inviterId: user.id, updatedAt: new Date() },
    })

  return { ok: true, inviteeName: invitee.name }
}

export async function respondToInvitation(invitationId: string, decision: 'accept' | 'decline') {
  const user = await requireUser()
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(entityInvitations)
      .where(and(eq(entityInvitations.id, invitationId), eq(entityInvitations.inviteeId, user.id)))
      .limit(1)
    if (!inv || inv.status !== 'pending') {
      throw new Error('Undangan tidak ditemukan atau sudah diproses.')
    }

    const nextStatus = decision === 'accept' ? 'accepted' : 'declined'
    await tx
      .update(entityInvitations)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(entityInvitations.id, inv.id))

    if (decision === 'accept') {
      if (inv.targetType === 'group') {
        await tx
          .insert(chatGroupMembers)
          .values({ id: crypto.randomUUID(), groupId: inv.targetId, userId: user.id, role: 'member' })
          .onConflictDoNothing()
      } else if (inv.targetType === 'page') {
        await tx
          .insert(pageFollows)
          .values({ id: crypto.randomUUID(), pageId: inv.targetId, userId: user.id })
          .onConflictDoNothing()
      }
    }

    return { ok: true, status: nextStatus, targetType: inv.targetType, targetId: inv.targetId }
  })
}

export async function getOrCreateGroupShareToken(groupId: string): Promise<{ token: string; path: string }> {
  const user = await requireUser()
  const [group] = await db.select().from(chatGroups).where(eq(chatGroups.id, groupId)).limit(1)
  if (!group) throw new Error('Grup tidak ditemukan.')

  const [membership] = await db
    .select({ id: chatGroupMembers.id })
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id)))
    .limit(1)
  if (!membership && group.ownerId !== user.id) {
    throw new Error('Anda bukan anggota grup ini.')
  }

  let token = group.shareToken
  if (!token) {
    token = crypto.randomUUID().replace(/-/g, '')
    await db.update(chatGroups).set({ shareToken: token }).where(eq(chatGroups.id, group.id))
  }
  return { token, path: `/groups/share/${token}` }
}

export async function getOrCreatePageShareToken(pageId: string): Promise<{ token: string; path: string }> {
  const user = await requireUser()
  const [page] = await db.select().from(communityPages).where(eq(communityPages.id, pageId)).limit(1)
  if (!page) throw new Error('Halaman tidak ditemukan.')
  if (page.ownerId !== user.id) {
    throw new Error('Hanya pemilik halaman yang dapat membagikan link ini.')
  }

  let token = page.shareToken
  if (!token) {
    token = crypto.randomUUID().replace(/-/g, '')
    await db.update(communityPages).set({ shareToken: token }).where(eq(communityPages.id, page.id))
  }
  return { token, path: `/community/share/${token}` }
}

export type EntityPublicProfile = {
  kind: 'group' | 'page'
  id: string
  ownerId: string
  name: string
  slug: string | null
  description: string
  category: string
  privacy: string
  avatarUrl: string
  bannerUrl: string
  memberOrFollowerCount: number
  sharePath: string
  createdAt: Date
}

export async function getGroupPublicProfile(groupId: string): Promise<EntityPublicProfile | null> {
  const user = await requireUser()
  const [group] = await db.select().from(chatGroups).where(eq(chatGroups.id, groupId)).limit(1)
  if (!group) return null

  const [members, [invite]] = await Promise.all([
    db.select({ userId: chatGroupMembers.userId }).from(chatGroupMembers).where(eq(chatGroupMembers.groupId, group.id)),
    db.select({ id: entityInvitations.id }).from(entityInvitations).where(and(
      eq(entityInvitations.targetType, 'group'),
      eq(entityInvitations.targetId, group.id),
      eq(entityInvitations.inviteeId, user.id),
    )).limit(1),
  ])

  const isMember = members.some((m) => m.userId === user.id)
  if (group.privacy === 'private' && !isMember && group.ownerId !== user.id && !invite) {
    return null
  }

  let token = group.shareToken
  if (!token && (isMember || group.ownerId === user.id)) {
    token = crypto.randomUUID().replace(/-/g, '')
    await db.update(chatGroups).set({ shareToken: token }).where(eq(chatGroups.id, group.id))
  }

  return {
    kind: 'group',
    id: group.id,
    ownerId: group.ownerId,
    name: group.name,
    slug: group.slug || null,
    description: group.description,
    category: group.category,
    privacy: group.privacy,
    avatarUrl: group.avatarUrl,
    bannerUrl: group.bannerUrl,
    memberOrFollowerCount: members.length,
    sharePath: group.slug ? `/group/${group.slug}` : token ? `/groups/share/${token}` : '',
    createdAt: group.createdAt,
  }
}

export async function getPagePublicProfile(pageId: string): Promise<EntityPublicProfile | null> {
  const user = await requireUser()
  const [page] = await db.select().from(communityPages).where(eq(communityPages.id, pageId)).limit(1)
  if (!page) return null

  const [follows, [invite]] = await Promise.all([
    db.select({ userId: pageFollows.userId }).from(pageFollows).where(eq(pageFollows.pageId, page.id)),
    db.select({ id: entityInvitations.id }).from(entityInvitations).where(and(
      eq(entityInvitations.targetType, 'page'),
      eq(entityInvitations.targetId, page.id),
      eq(entityInvitations.inviteeId, user.id),
    )).limit(1),
  ])

  const isFollower = follows.some((f) => f.userId === user.id)
  if (page.privacy === 'private' && !isFollower && page.ownerId !== user.id && !invite) {
    return null
  }

  let token = page.shareToken
  if (!token && page.ownerId === user.id) {
    token = crypto.randomUUID().replace(/-/g, '')
    await db.update(communityPages).set({ shareToken: token }).where(eq(communityPages.id, page.id))
  }

  return {
    kind: 'page',
    id: page.id,
    ownerId: page.ownerId,
    name: page.name,
    slug: page.slug,
    description: page.description,
    category: page.category,
    privacy: page.privacy,
    avatarUrl: page.avatarUrl,
    bannerUrl: page.bannerUrl,
    memberOrFollowerCount: follows.length,
    sharePath: page.slug ? `/community/${page.slug}` : token ? `/community/share/${token}` : '',
    createdAt: page.createdAt,
  }
}
