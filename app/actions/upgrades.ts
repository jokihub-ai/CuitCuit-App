'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { asc, and, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { ensurePageModeratorsTable } from '@/app/actions/moderators'
import { maskEmail } from '@/lib/utils'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { validateUsername } from '@/lib/username'
import {
  appSettings,
  bankAccounts,
  chatGroupMembers,
  chatGroups,
  commissionClaims,
  communityPages,
  groupMessages,
  pageFollows,
  posts,
  users,
  wallets,
  walletTransactions,
} from '@/lib/db/schema'

function todayKey() {
  return new Date().toISOString().slice(0, 10)
}

function startOfTodayUtc() {
  return new Date(`${todayKey()}T00:00:00.000Z`)
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`
}

function daysSince(date: Date | string): number {
  const diffMs = Date.now() - new Date(date).getTime()
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)))
}

function sanitizeImageUrl(raw: string | undefined): string {
  const val = (raw ?? '').trim()
  if (!val) return ''
  if (val.startsWith('https://') || val.startsWith('http://')) {
    return val.slice(0, 2000)
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val)) {
    if (val.length > 3_500_000) {
      throw new Error('Ukuran foto/banner maksimal 2 MB.')
    }
    return val
  }
  throw new Error('Format gambar tidak valid. Gunakan URL http(s):// atau unggah file gambar.')
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  await ensureFeatureTables()
  return session.user
}

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

async function requireAdmin() {
  const user = await requireUser()
  if (!getAdminEmails().includes(user.email.toLowerCase())) {
    throw new Error('Akses khusus admin')
  }
  return user
}

async function getSettingInt(key: string, fallback: number): Promise<number> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key))
  if (!row) return fallback
  const n = Number.parseInt(row.value, 10)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

/* ============================================================
   3. FOTO PROFIL PENGGUNA
   ============================================================ */

export async function getUserAvatar(): Promise<string> {
  const user = await requireUser()
  const [row] = await db.select({ image: users.image }).from(users).where(eq(users.id, user.id))
  return row?.image ?? ''
}

export async function updateUserAvatar(imageUrl: string) {
  const user = await requireUser()
  const clean = sanitizeImageUrl(imageUrl)
  await db
    .update(users)
    .set({ image: clean || null, updatedAt: new Date() })
    .where(eq(users.id, user.id))
  return { ok: true, image: clean }
}

/* ============================================================
   5. REKENING BANK TERKUNCI (MAKSIMAL 5)
   ============================================================ */

export type BankAccountItem = {
  id: string
  bankName: string
  accountNumber: string
  accountHolder: string
  isActive: boolean
  createdAt: Date
}

export async function getBankAccounts(): Promise<BankAccountItem[]> {
  const user = await requireUser()
  await ensureFeatureTables()
  return db
    .select({
      id: bankAccounts.id,
      bankName: bankAccounts.bankName,
      accountNumber: bankAccounts.accountNumber,
      accountHolder: bankAccounts.accountHolder,
      isActive: bankAccounts.isActive,
      createdAt: bankAccounts.createdAt,
    })
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, user.id))
    .orderBy(desc(bankAccounts.createdAt))
}

export async function addBankAccount(input: {
  bankName: string
  accountNumber: string
  accountHolder: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const user = await requireUser()
    await ensureFeatureTables()
    const bankName = (input.bankName ?? '').trim().slice(0, 60)
    const accountNumber = (input.accountNumber ?? '').replace(/[^\d]/g, '').slice(0, 30)

    const existing = await db
      .select({
        id: bankAccounts.id,
        accountNumber: bankAccounts.accountNumber,
        accountHolder: bankAccounts.accountHolder,
      })
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, user.id))
      .orderBy(asc(bankAccounts.createdAt))

    if (existing.length >= 5) {
      return { ok: false, error: 'Maksimal 5 rekening yang dapat disimpan.' }
    }

    // Lock account holder name permanently to the first saved bank account
    const lockedHolder = existing[0]?.accountHolder?.trim()
    const accountHolder = (lockedHolder || (input.accountHolder ?? '').trim()).slice(0, 100)

    if (!bankName || !accountNumber || !accountHolder) {
      return { ok: false, error: 'Nama bank/e-wallet, nomor rekening (angka), dan nama pemilik wajib diisi.' }
    }

    const [globalDup] = await db
      .select({ id: bankAccounts.id, userId: bankAccounts.userId })
      .from(bankAccounts)
      .where(eq(bankAccounts.accountNumber, accountNumber))
      .limit(1)

    if (globalDup) {
      if (globalDup.userId === user.id) {
        return { ok: false, error: 'Nomor rekening ini sudah tersimpan di akun Anda.' }
      }
      return { ok: false, error: 'Nomor rekening ini sudah digunakan pada akun lain.' }
    }

    await db.insert(bankAccounts).values({
      id: makeId('bank'),
      userId: user.id,
      bankName,
      accountNumber,
      accountHolder,
      isActive: true,
    })
    return { ok: true }
  } catch (err) {
    const code = (err as { code?: string; cause?: { code?: string } })?.code
      ?? (err as { cause?: { code?: string } })?.cause?.code
    if (code === '23505') {
      return { ok: false, error: 'Nomor rekening ini sudah digunakan pada akun lain.' }
    }
    const detail = err instanceof Error ? err.message : ''
    if (detail === 'Unauthorized') {
      return { ok: false, error: 'Sesi masuk berakhir. Silakan muat ulang halaman dan masuk kembali.' }
    }
    console.error('addBankAccount failed:', err)
    return { ok: false, error: 'Gagal menyimpan rekening ke database. Silakan coba lagi.' }
  }
}

export async function toggleBankAccountActive(
  bankAccountId: string,
  isActive: boolean,
): Promise<{ ok: true; isActive: boolean } | { ok: false; error: string }> {
  try {
    const user = await requireUser()
    await ensureFeatureTables()
    const [row] = await db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.userId, user.id)))
      .limit(1)
    if (!row) return { ok: false, error: 'Rekening tidak ditemukan.' }
    await db
      .update(bankAccounts)
      .set({ isActive: Boolean(isActive) })
      .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.userId, user.id)))
    return { ok: true, isActive: Boolean(isActive) }
  } catch (err) {
    console.error('toggleBankAccountActive failed:', err)
    return { ok: false, error: 'Gagal memperbarui status rekening. Silakan coba lagi.' }
  }
}

/* ============================================================
   1. PENGATURAN GRUP ALA FB + MUTE/KELUARKAN ANGGOTA
   ============================================================ */

export type GroupManageItem = {
  id: string
  name: string
  slug: string
  description: string
  avatarUrl: string
  bannerUrl: string
  category: string
  privacy: string
  ageDays: number
  activeMembers: number
  myRole: 'owner' | 'moderator'
  members: Array<{
    memberId: string
    userId: string
    name: string
    email: string
    role: string
    isMuted: boolean
  }>
}

export async function getMyGroupsForManage(): Promise<GroupManageItem[]> {
  const user = await requireUser()
  const modRows = await db
    .select({ groupId: chatGroupMembers.groupId })
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.userId, user.id), eq(chatGroupMembers.role, 'moderator')))
  const modGroupIds = modRows.map((r) => r.groupId)

  const ownedGroups = await db
    .select()
    .from(chatGroups)
    .where(eq(chatGroups.ownerId, user.id))
    .orderBy(desc(chatGroups.createdAt))
  const modGroups = modGroupIds.length
    ? await db
        .select()
        .from(chatGroups)
        .where(inArray(chatGroups.id, modGroupIds))
        .orderBy(desc(chatGroups.createdAt))
    : []
  const groupSeen = new Set<string>()
  const groups = [...ownedGroups, ...modGroups].filter((g) => {
    if (groupSeen.has(g.id)) return false
    groupSeen.add(g.id)
    return true
  })

  if (groups.length === 0) return []
  const groupIds = groups.map((g) => g.id)

  const [members, msgs] = await Promise.all([
    db.select().from(chatGroupMembers).where(inArray(chatGroupMembers.groupId, groupIds)),
    db
      .select({ groupId: groupMessages.groupId, senderId: groupMessages.senderId })
      .from(groupMessages)
      .where(inArray(groupMessages.groupId, groupIds)),
  ])

  const userIds = Array.from(new Set(members.map((m) => m.userId)))
  const userRows = userIds.length
    ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, userIds))
    : []
  const userMap = new Map(userRows.map((u) => [u.id, u]))

  const activeByGroup = new Map<string, Set<string>>()
  for (const m of msgs) {
    if (!activeByGroup.has(m.groupId)) activeByGroup.set(m.groupId, new Set())
    activeByGroup.get(m.groupId)!.add(m.senderId)
  }

  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    slug: g.slug,
    description: g.description,
    avatarUrl: g.avatarUrl,
    bannerUrl: g.bannerUrl,
    category: g.category,
    privacy: g.privacy,
    ageDays: daysSince(g.createdAt),
    activeMembers: activeByGroup.get(g.id)?.size ?? 0,
    myRole: g.ownerId === user.id ? 'owner' : 'moderator',
    members: members
      .filter((m) => m.groupId === g.id)
      .map((m) => ({
        memberId: m.id,
        userId: m.userId,
        name: userMap.get(m.userId)?.name ?? 'Pengguna',
        email: maskEmail(userMap.get(m.userId)?.email ?? ''),
        role: m.role,
        isMuted: m.isMuted,
      })),
  }))
}

export async function updateGroupSettings(input: {
  groupId: string
  name: string
  slug?: string
  description: string
  category: string
  privacy: 'public' | 'private'
  avatarUrl?: string
  bannerUrl?: string
}) {
  const user = await requireUser()
  const [group] = await db
    .select()
    .from(chatGroups)
    .where(and(eq(chatGroups.id, input.groupId), eq(chatGroups.ownerId, user.id)))
  if (!group) throw new Error('Grup tidak ditemukan atau Anda bukan pemiliknya.')

  let nextSlug = group.slug
  if (input.slug !== undefined) {
    const check = validateUsername(input.slug, 'group')
    if (!check.ok) throw new Error(check.error)
    nextSlug = check.value
    if (nextSlug) {
      const taken = await pool.query<{ id: string }>(
        `SELECT "id" FROM "chat_groups" WHERE lower("slug") = lower($1) AND "id" <> $2 LIMIT 1`,
        [nextSlug, group.id],
      )
      if (taken.rows.length > 0) {
        throw new Error(`Username grup "@${nextSlug}" sudah digunakan grup lain.`)
      }
    }
  }

  await db
    .update(chatGroups)
    .set({
      name: input.name.trim().slice(0, 80) || group.name,
      slug: nextSlug,
      description: input.description.trim().slice(0, 400),
      category: input.category.trim().slice(0, 40) || 'Umum',
      privacy: input.privacy === 'private' ? 'private' : 'public',
      avatarUrl: input.avatarUrl !== undefined ? sanitizeImageUrl(input.avatarUrl) : group.avatarUrl,
      bannerUrl: input.bannerUrl !== undefined ? sanitizeImageUrl(input.bannerUrl) : group.bannerUrl,
      updatedAt: new Date(),
    })
    .where(eq(chatGroups.id, group.id))
  return { ok: true }
}

export async function toggleMuteGroupMember(groupId: string, targetUserId: string) {
  const user = await requireUser()
  const [group] = await db
    .select({ id: chatGroups.id, ownerId: chatGroups.ownerId })
    .from(chatGroups)
    .where(eq(chatGroups.id, groupId))
  if (!group) throw new Error('Grup tidak ditemukan.')

  const isOwner = group.ownerId === user.id
  if (!isOwner) {
    const [mod] = await db
      .select({ id: chatGroupMembers.id })
      .from(chatGroupMembers)
      .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id), eq(chatGroupMembers.role, 'moderator')))
    if (!mod) throw new Error('Hanya pemilik atau moderator grup yang dapat membisukan anggota.')
  }

  const [member] = await db
    .select()
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, targetUserId)))
  if (!member) throw new Error('Anggota tidak ditemukan.')
  if (member.role === 'owner') throw new Error('Tidak dapat membisukan pemilik grup.')
  if (!isOwner && member.role === 'moderator') throw new Error('Moderator tidak dapat membisukan sesama moderator.')

  const nextMuted = !member.isMuted
  await db
    .update(chatGroupMembers)
    .set({ isMuted: nextMuted })
    .where(eq(chatGroupMembers.id, member.id))
  return { isMuted: nextMuted }
}

export async function removeGroupMember(groupId: string, targetUserId: string) {
  const user = await requireUser()
  if (targetUserId === user.id) throw new Error('Tidak dapat mengeluarkan diri sendiri.')
  const [group] = await db
    .select({ id: chatGroups.id, ownerId: chatGroups.ownerId })
    .from(chatGroups)
    .where(eq(chatGroups.id, groupId))
  if (!group) throw new Error('Grup tidak ditemukan.')

  const isOwner = group.ownerId === user.id
  if (!isOwner) {
    const [mod] = await db
      .select({ id: chatGroupMembers.id })
      .from(chatGroupMembers)
      .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, user.id), eq(chatGroupMembers.role, 'moderator')))
    if (!mod) throw new Error('Hanya pemilik atau moderator grup yang dapat mengeluarkan anggota.')
  }

  const [target] = await db
    .select({ role: chatGroupMembers.role })
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, targetUserId)))
  if (target?.role === 'owner') throw new Error('Tidak dapat mengeluarkan pemilik grup.')
  if (!isOwner && target?.role === 'moderator') throw new Error('Moderator tidak dapat mengeluarkan sesama moderator.')

  await db
    .delete(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, targetUserId)))
  return { ok: true }
}

/* ============================================================
   2. PENGATURAN HALAMAN / FANSPAGE ALA FB + VIEW TRACKING
   ============================================================ */

export type PageManageItem = {
  id: string
  name: string
  slug: string
  description: string
  category: string
  privacy: string
  avatarUrl: string
  bannerUrl: string
  viewCount: number
  ageDays: number
  myRole: 'owner' | 'moderator'
}

export async function getMyPagesForManage(): Promise<PageManageItem[]> {
  const user = await requireUser()
  await ensurePageModeratorsTable()

  const modRes = await pool.query<{ pageId: string }>(
    `SELECT "pageId" FROM "page_moderators" WHERE "userId" = $1`,
    [user.id],
  )
  const modPageIds = modRes.rows.map((r) => r.pageId)

  const ownedRows = await db
    .select()
    .from(communityPages)
    .where(eq(communityPages.ownerId, user.id))
    .orderBy(desc(communityPages.createdAt))
  const modRows = modPageIds.length
    ? await db
        .select()
        .from(communityPages)
        .where(inArray(communityPages.id, modPageIds))
        .orderBy(desc(communityPages.createdAt))
    : []

  const seen = new Set<string>()
  const rows = [...ownedRows, ...modRows].filter((p) => {
    if (seen.has(p.id)) return false
    seen.add(p.id)
    return true
  })

  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    category: p.category,
    privacy: p.privacy,
    avatarUrl: p.avatarUrl,
    bannerUrl: p.bannerUrl,
    viewCount: p.viewCount,
    ageDays: daysSince(p.createdAt),
    myRole: p.ownerId === user.id ? 'owner' : 'moderator',
  }))
}

export async function updatePageSettings(input: {
  pageId: string
  name: string
  slug?: string
  description: string
  category: string
  privacy?: 'public' | 'private'
  avatarUrl?: string
  bannerUrl?: string
}) {
  const user = await requireUser()
  const [page] = await db
    .select()
    .from(communityPages)
    .where(eq(communityPages.id, input.pageId))
  if (!page) throw new Error('Halaman tidak ditemukan.')
  if (page.ownerId !== user.id) {
    await ensurePageModeratorsTable()
    const modCheck = await pool.query<{ id: string }>(
      `SELECT "id" FROM "page_moderators" WHERE "pageId" = $1 AND "userId" = $2 LIMIT 1`,
      [input.pageId, user.id],
    )
    if (modCheck.rows.length === 0) {
      throw new Error('Hanya pemilik atau moderator halaman yang dapat mengubah pengaturan.')
    }
  }

  let nextSlug = page.slug
  if (input.slug !== undefined) {
    const check = validateUsername(input.slug, 'page')
    if (!check.ok) throw new Error(check.error)
    nextSlug = check.value
    if (nextSlug.toLowerCase() !== page.slug.toLowerCase()) {
      const taken = await pool.query<{ id: string }>(
        `SELECT "id" FROM "community_pages" WHERE lower("slug") = lower($1) AND "id" <> $2 LIMIT 1`,
        [nextSlug, page.id],
      )
      if (taken.rows.length > 0) {
        throw new Error(`Username halaman "@${nextSlug}" sudah digunakan halaman lain.`)
      }
    }
  }

  await db
    .update(communityPages)
    .set({
      name: input.name.trim().slice(0, 80) || page.name,
      slug: nextSlug,
      description: input.description.trim().slice(0, 400),
      category: input.category.trim().slice(0, 40) || 'Komunitas',
      privacy: input.privacy === 'private' ? 'private' : input.privacy === 'public' ? 'public' : page.privacy,
      avatarUrl: input.avatarUrl !== undefined ? sanitizeImageUrl(input.avatarUrl) : page.avatarUrl,
      bannerUrl: input.bannerUrl !== undefined ? sanitizeImageUrl(input.bannerUrl) : page.bannerUrl,
      updatedAt: new Date(),
    })
    .where(eq(communityPages.id, page.id))
  return { ok: true }
}

const pageViewCooldown = new Map<string, number>()
const PAGE_VIEW_COOLDOWN_MS = 10 * 60 * 1000 // 10 menit per user per halaman

export async function recordPageView(pageId: string) {
  try {
    const cleanId = typeof pageId === 'string' ? pageId.trim() : ''
    if (!cleanId || cleanId.length > 100) return
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return

    const key = `${userId}:${cleanId}`
    const now = Date.now()
    const last = pageViewCooldown.get(key) ?? 0
    if (now - last < PAGE_VIEW_COOLDOWN_MS) return
    if (pageViewCooldown.size > 5000) pageViewCooldown.clear()
    pageViewCooldown.set(key, now)

    await ensureFeatureTables()
    await db
      .update(communityPages)
      .set({ viewCount: sql`${communityPages.viewCount} + 1` })
      .where(eq(communityPages.id, cleanId))
  } catch {
    // Non-critical metric
  }
}

/* ============================================================
   SYARAT KOMISI GRUP (60 HARI / 50 ANGGOTA AKTIF, Rp 100/ANGGOTA)
   & KOMISI HALAMAN (60 HARI, BERBASIS VIEW)
   ============================================================ */

export async function getExtendedAdminRates() {
  const [
    dailyLogin,
    groupPerActiveMember,
    pagePer1kViews,
    groupMinAgeDays,
    groupMinMembers,
    groupMinActiveMembers,
    groupMinActiveDaysPerMember,
    pageMinAgeDays,
    pageMinFollowers,
  ] = await Promise.all([
    getSettingInt('daily_login_commission', 50),
    getSettingInt('group_rate_per_active_member', 100),
    getSettingInt('page_rate_per_1k_views', 5000),
    getSettingInt('group_min_age_days', 60),
    getSettingInt('group_min_members', 5000),
    getSettingInt('group_min_active_members', 200),
    getSettingInt('group_min_active_days_per_member', 20),
    getSettingInt('page_min_age_days', 60),
    getSettingInt('page_min_followers', 5000),
  ])
  return {
    dailyLogin,
    groupPerActiveMember,
    pagePer1kViews,
    groupMinAgeDays,
    groupMinMembers,
    groupMinActiveMembers,
    groupMinActiveDaysPerMember,
    pageMinAgeDays,
    pageMinFollowers,
  }
}

export async function updateExtendedAdminRates(input: {
  dailyLogin: number
  groupPerActiveMember: number
  pagePer1kViews: number
  groupMinAgeDays?: number
  groupMinMembers?: number
  groupMinActiveMembers?: number
  groupMinActiveDaysPerMember?: number
  pageMinAgeDays?: number
  pageMinFollowers?: number
}) {
  await requireAdmin()
  const pairs: Array<readonly [string, number]> = [
    ['daily_login_commission', Math.max(0, Math.floor(Number(input.dailyLogin) || 0))],
    ['group_rate_per_active_member', Math.max(0, Math.floor(Number(input.groupPerActiveMember) || 0))],
    ['page_rate_per_1k_views', Math.max(0, Math.floor(Number(input.pagePer1kViews) || 0))],
  ]
  if (input.groupMinAgeDays !== undefined) {
    pairs.push(['group_min_age_days', Math.max(0, Math.floor(Number(input.groupMinAgeDays) || 0))])
  }
  if (input.groupMinMembers !== undefined) {
    pairs.push(['group_min_members', Math.max(0, Math.floor(Number(input.groupMinMembers) || 0))])
  }
  if (input.groupMinActiveMembers !== undefined) {
    pairs.push(['group_min_active_members', Math.max(0, Math.floor(Number(input.groupMinActiveMembers) || 0))])
  }
  if (input.groupMinActiveDaysPerMember !== undefined) {
    const clampedDays = Math.min(30, Math.max(1, Math.floor(Number(input.groupMinActiveDaysPerMember) || 20)))
    pairs.push(['group_min_active_days_per_member', clampedDays])
  }
  if (input.pageMinAgeDays !== undefined) {
    pairs.push(['page_min_age_days', Math.max(0, Math.floor(Number(input.pageMinAgeDays) || 0))])
  }
  if (input.pageMinFollowers !== undefined) {
    pairs.push(['page_min_followers', Math.max(0, Math.floor(Number(input.pageMinFollowers) || 0))])
  }
  for (const [key, val] of pairs) {
    await db
      .insert(appSettings)
      .values({ key, value: String(val), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: String(val), updatedAt: new Date() },
      })
  }
  return { ok: true }
}

export async function getCommissionEligibility() {
  const user = await requireUser()
  const [rates, myGroups, myPages, claims] = await Promise.all([
    getExtendedAdminRates(),
    db.select().from(chatGroups).where(eq(chatGroups.ownerId, user.id)),
    db.select().from(communityPages).where(eq(communityPages.ownerId, user.id)),
    db
      .select()
      .from(commissionClaims)
      .where(and(eq(commissionClaims.userId, user.id), eq(commissionClaims.claimDate, todayKey()))),
  ])

  const claimedSet = new Set(claims.map((c) => `${c.targetType}:${c.targetId}`))

  const groupIds = myGroups.map((g) => g.id)
  const pageIds = myPages.map((p) => p.id)
  const monthStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const [msgs, groupMemberRows, pageFollowerRows] = await Promise.all([
    groupIds.length
      ? db
          .select({
            groupId: groupMessages.groupId,
            senderId: groupMessages.senderId,
            createdAt: groupMessages.createdAt,
          })
          .from(groupMessages)
          .where(and(inArray(groupMessages.groupId, groupIds), gte(groupMessages.createdAt, monthStart)))
      : Promise.resolve([]),
    groupIds.length
      ? db
          .select({ groupId: chatGroupMembers.groupId })
          .from(chatGroupMembers)
          .where(inArray(chatGroupMembers.groupId, groupIds))
      : Promise.resolve([]),
    pageIds.length
      ? db
          .select({ pageId: pageFollows.pageId })
          .from(pageFollows)
          .where(inArray(pageFollows.pageId, pageIds))
      : Promise.resolve([]),
  ])

  // Hitung hari aktif unik per anggota dalam 30 hari terakhir.
  // Anggota dihitung aktif bila aktif >= rates.groupMinActiveDaysPerMember (default 20 hari/bulan).
  const activeDaysByGroupMember = new Map<string, Map<string, Set<string>>>()
  for (const m of msgs) {
    const dayKey = new Date(m.createdAt).toISOString().slice(0, 10)
    if (!activeDaysByGroupMember.has(m.groupId)) activeDaysByGroupMember.set(m.groupId, new Map())
    const membersMap = activeDaysByGroupMember.get(m.groupId)!
    if (!membersMap.has(m.senderId)) membersMap.set(m.senderId, new Set())
    membersMap.get(m.senderId)!.add(dayKey)
  }

  const activeByGroup = new Map<string, Set<string>>()
  const minDaysRequired = Math.max(1, rates.groupMinActiveDaysPerMember || 20)
  for (const [gId, membersMap] of activeDaysByGroupMember.entries()) {
    const qualified = new Set<string>()
    for (const [senderId, days] of membersMap.entries()) {
      if (days.size >= minDaysRequired) qualified.add(senderId)
    }
    activeByGroup.set(gId, qualified)
  }

  const memberCountByGroup = new Map<string, number>()
  for (const row of groupMemberRows) {
    memberCountByGroup.set(row.groupId, (memberCountByGroup.get(row.groupId) ?? 0) + 1)
  }

  const followerCountByPage = new Map<string, number>()
  for (const row of pageFollowerRows) {
    followerCountByPage.set(row.pageId, (followerCountByPage.get(row.pageId) ?? 0) + 1)
  }

  return {
    rates,
    groups: myGroups.map((g) => {
      const ageDays = daysSince(g.createdAt)
      const memberCount = memberCountByGroup.get(g.id) ?? 0
      const activeMembers = activeByGroup.get(g.id)?.size ?? 0
      const eligible =
        ageDays >= rates.groupMinAgeDays &&
        memberCount >= rates.groupMinMembers &&
        activeMembers >= rates.groupMinActiveMembers
      const estimatedAmount = activeMembers * rates.groupPerActiveMember
      return {
        id: g.id,
        name: g.name,
        ageDays,
        memberCount,
        activeMembers,
        eligible,
        estimatedAmount,
        claimedToday: claimedSet.has(`group:${g.id}`),
      }
    }),
    pages: myPages.map((p) => {
      const ageDays = daysSince(p.createdAt)
      const followerCount = followerCountByPage.get(p.id) ?? 0
      const eligible = ageDays >= rates.pageMinAgeDays && followerCount >= rates.pageMinFollowers
      const estimatedAmount = Math.floor((p.viewCount * rates.pagePer1kViews) / 1000)
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        ageDays,
        followerCount,
        viewCount: p.viewCount,
        eligible,
        estimatedAmount,
        claimedToday: claimedSet.has(`page:${p.id}`),
      }
    }),
  }
}

export async function claimQualifiedGroupCommission(groupId: string) {
  const user = await requireUser()
  const [group] = await db
    .select()
    .from(chatGroups)
    .where(and(eq(chatGroups.id, groupId), eq(chatGroups.ownerId, user.id)))
  if (!group) throw new Error('Grup tidak ditemukan atau Anda bukan pemiliknya.')

  const rates = await getExtendedAdminRates()
  const ageDays = daysSince(group.createdAt)
  const monthStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const minDaysRequired = Math.max(1, rates.groupMinActiveDaysPerMember || 20)
  const [msgs, groupMembersRows] = await Promise.all([
    db
      .select({ senderId: groupMessages.senderId, createdAt: groupMessages.createdAt })
      .from(groupMessages)
      .where(and(eq(groupMessages.groupId, groupId), gte(groupMessages.createdAt, monthStart))),
    db
      .select({ id: chatGroupMembers.id })
      .from(chatGroupMembers)
      .where(eq(chatGroupMembers.groupId, groupId)),
  ])
  const memberCount = groupMembersRows.length
  const daysByMember = new Map<string, Set<string>>()
  for (const m of msgs) {
    const dayKey = new Date(m.createdAt).toISOString().slice(0, 10)
    if (!daysByMember.has(m.senderId)) daysByMember.set(m.senderId, new Set())
    daysByMember.get(m.senderId)!.add(dayKey)
  }
  let activeMembers = 0
  for (const days of daysByMember.values()) {
    if (days.size >= minDaysRequired) activeMembers += 1
  }

  if (
    ageDays < rates.groupMinAgeDays ||
    memberCount < rates.groupMinMembers ||
    activeMembers < rates.groupMinActiveMembers
  ) {
    throw new Error(
      `Belum memenuhi syarat: umur grup ${ageDays}/${rates.groupMinAgeDays} hari, total anggota ${memberCount.toLocaleString('id-ID')}/${rates.groupMinMembers.toLocaleString('id-ID')}, dan anggota aktif (minimal ${minDaysRequired} hari/bulan) ${activeMembers}/${rates.groupMinActiveMembers}.`,
    )
  }

  const rate = rates.groupPerActiveMember
  const amount = activeMembers * rate
  if (amount <= 0) throw new Error(`Belum ada anggota yang aktif minimal ${minDaysRequired} hari dalam 30 hari terakhir.`)

  const date = todayKey()
  await ensureFeatureTables()
  await db.transaction(async (tx) => {
    await tx
      .insert(wallets)
      .values({ userId: user.id, balance: 0, coinBalance: 0, lastLoginClaimDate: '' })
      .onConflictDoNothing()
    const [inserted] = await tx
      .insert(commissionClaims)
      .values({
        id: makeId('clm'),
        userId: user.id,
        targetType: 'group',
        targetId: groupId,
        claimDate: date,
        amount,
      })
      .onConflictDoNothing()
      .returning()
    if (!inserted) throw new Error('Komisi grup ini sudah diklaim hari ini.')

    await tx
      .update(wallets)
      .set({ coinBalance: sql`${wallets.coinBalance} + ${amount}`, updatedAt: new Date() })
      .where(eq(wallets.userId, user.id))
  })

  await pool.query(
    `INSERT INTO "coin_transactions"
      ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
     VALUES ($1, $2, 'group_commission_coin', NULL, $3, $4, 0, 0, 'Komisi Grup', '', $5, 'completed', NOW())`,
    [
      makeId('ctx'),
      user.id,
      `Komisi Grup: ${group.name}`,
      amount,
      `Komisi grup ${group.name} (${activeMembers} anggota aktif ≥${minDaysRequired} hari/bln × ${rate} Koin)`,
    ],
  )
  return { amount }
}

export async function claimQualifiedPageCommission(pageId: string) {
  const user = await requireUser()
  const [page] = await db
    .select()
    .from(communityPages)
    .where(and(eq(communityPages.id, pageId), eq(communityPages.ownerId, user.id)))
  if (!page) throw new Error('Halaman tidak ditemukan atau Anda bukan pemiliknya.')

  const rates = await getExtendedAdminRates()
  const ageDays = daysSince(page.createdAt)
  const followerRows = await db
    .select({ id: pageFollows.id })
    .from(pageFollows)
    .where(eq(pageFollows.pageId, pageId))
  const followerCount = followerRows.length
  if (ageDays < rates.pageMinAgeDays || followerCount < rates.pageMinFollowers) {
    throw new Error(
      `Belum memenuhi syarat: umur halaman ${ageDays}/${rates.pageMinAgeDays} hari dan follower ${followerCount.toLocaleString('id-ID')}/${rates.pageMinFollowers.toLocaleString('id-ID')}.`,
    )
  }

  const [postCheck] = await db.select({ id: posts.id }).from(posts).where(eq(posts.pageId, pageId)).limit(1)
  if (!postCheck) {
    throw new Error('Halaman harus memiliki minimal 1 postingan.')
  }

  const ratePer1k = rates.pagePer1kViews
  const amount = Math.floor((page.viewCount * ratePer1k) / 1000)
  if (amount <= 0) {
    throw new Error(`View belum cukup untuk pencairan (saat ini ${page.viewCount} views, tarif ${ratePer1k} Koin/1.000 views).`)
  }

  const date = todayKey()
  await ensureFeatureTables()
  await db.transaction(async (tx) => {
    await tx
      .insert(wallets)
      .values({ userId: user.id, balance: 0, coinBalance: 0, lastLoginClaimDate: '' })
      .onConflictDoNothing()
    const [inserted] = await tx
      .insert(commissionClaims)
      .values({
        id: makeId('clm'),
        userId: user.id,
        targetType: 'page',
        targetId: pageId,
        claimDate: date,
        amount,
      })
      .onConflictDoNothing()
      .returning()
    if (!inserted) throw new Error('Komisi halaman ini sudah diklaim hari ini.')

    await tx
      .update(wallets)
      .set({ coinBalance: sql`${wallets.coinBalance} + ${amount}`, updatedAt: new Date() })
      .where(eq(wallets.userId, user.id))
  })

  await pool.query(
    `INSERT INTO "coin_transactions"
      ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
     VALUES ($1, $2, 'page_commission_coin', NULL, $3, $4, 0, 0, 'Komisi Halaman', '', $5, 'completed', NOW())`,
    [
      makeId('ctx'),
      user.id,
      `Komisi Status: ${page.name}`,
      amount,
      `Komisi views halaman ${page.name} (${page.viewCount} views)`,
    ],
  )
  return { amount }
}
