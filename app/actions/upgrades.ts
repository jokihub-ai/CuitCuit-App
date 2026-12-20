'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { maskEmail } from '@/lib/utils'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import {
  appSettings,
  bankAccounts,
  chatGroupMembers,
  chatGroups,
  commissionClaims,
  communityPages,
  groupMessages,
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
  if (val.startsWith('https://') || val.startsWith('http://') || val.startsWith('data:image/')) {
    return val.slice(0, 500_000)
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
}) {
  const user = await requireUser()
  await ensureFeatureTables()
  const bankName = input.bankName.trim().slice(0, 60)
  const accountNumber = input.accountNumber.replace(/[^\d]/g, '').slice(0, 30)
  const accountHolder = input.accountHolder.trim().slice(0, 100)

  if (!bankName || !accountNumber || !accountHolder) {
    throw new Error('Nama bank/e-wallet, nomor rekening, dan nama pemilik wajib diisi.')
  }

  const existing = await db
    .select({ id: bankAccounts.id, accountNumber: bankAccounts.accountNumber })
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, user.id))

  if (existing.length >= 5) {
    throw new Error('Maksimal 5 rekening yang dapat disimpan.')
  }

  const [globalDup] = await db
    .select({ id: bankAccounts.id, userId: bankAccounts.userId })
    .from(bankAccounts)
    .where(eq(bankAccounts.accountNumber, accountNumber))
    .limit(1)

  if (globalDup) {
    if (globalDup.userId === user.id) {
      throw new Error('Nomor rekening ini sudah tersimpan di akun Anda.')
    }
    throw new Error('Nomor rekening ini sudah digunakan pada akun lain.')
  }

  try {
    await db.insert(bankAccounts).values({
      id: makeId('bank'),
      userId: user.id,
      bankName,
      accountNumber,
      accountHolder,
    })
  } catch (err) {
    const code = (err as { code?: string; cause?: { code?: string } })?.code
      ?? (err as { cause?: { code?: string } })?.cause?.code
    if (code === '23505') {
      throw new Error('Nomor rekening ini sudah digunakan pada akun lain.')
    }
    throw err
  }
  return { ok: true }
}

export async function toggleBankAccountActive(bankAccountId: string, isActive: boolean) {
  const user = await requireUser()
  await ensureFeatureTables()
  const [row] = await db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.userId, user.id)))
    .limit(1)
  if (!row) throw new Error('Rekening tidak ditemukan.')
  await db
    .update(bankAccounts)
    .set({ isActive: Boolean(isActive) })
    .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.userId, user.id)))
  return { ok: true, isActive: Boolean(isActive) }
}

/* ============================================================
   1. PENGATURAN GRUP ALA FB + MUTE/KELUARKAN ANGGOTA
   ============================================================ */

export type GroupManageItem = {
  id: string
  name: string
  description: string
  avatarUrl: string
  bannerUrl: string
  category: string
  privacy: string
  ageDays: number
  activeMembers: number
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
  const groups = await db
    .select()
    .from(chatGroups)
    .where(eq(chatGroups.ownerId, user.id))
    .orderBy(desc(chatGroups.createdAt))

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
    description: g.description,
    avatarUrl: g.avatarUrl,
    bannerUrl: g.bannerUrl,
    category: g.category,
    privacy: g.privacy,
    ageDays: daysSince(g.createdAt),
    activeMembers: activeByGroup.get(g.id)?.size ?? 0,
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

  await db
    .update(chatGroups)
    .set({
      name: input.name.trim().slice(0, 80) || group.name,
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
    .select({ id: chatGroups.id })
    .from(chatGroups)
    .where(and(eq(chatGroups.id, groupId), eq(chatGroups.ownerId, user.id)))
  if (!group) throw new Error('Hanya pemilik grup yang dapat membisukan anggota.')

  const [member] = await db
    .select()
    .from(chatGroupMembers)
    .where(and(eq(chatGroupMembers.groupId, groupId), eq(chatGroupMembers.userId, targetUserId)))
  if (!member) throw new Error('Anggota tidak ditemukan.')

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
    .select({ id: chatGroups.id })
    .from(chatGroups)
    .where(and(eq(chatGroups.id, groupId), eq(chatGroups.ownerId, user.id)))
  if (!group) throw new Error('Hanya pemilik grup yang dapat mengeluarkan anggota.')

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
}

export async function getMyPagesForManage(): Promise<PageManageItem[]> {
  const user = await requireUser()
  const rows = await db
    .select()
    .from(communityPages)
    .where(eq(communityPages.ownerId, user.id))
    .orderBy(desc(communityPages.createdAt))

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
  }))
}

export async function updatePageSettings(input: {
  pageId: string
  name: string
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
    .where(and(eq(communityPages.id, input.pageId), eq(communityPages.ownerId, user.id)))
  if (!page) throw new Error('Halaman tidak ditemukan atau Anda bukan pemiliknya.')

  await db
    .update(communityPages)
    .set({
      name: input.name.trim().slice(0, 80) || page.name,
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

export async function recordPageView(pageId: string) {
  try {
    await ensureFeatureTables()
    await db
      .update(communityPages)
      .set({ viewCount: sql`${communityPages.viewCount} + 1` })
      .where(eq(communityPages.id, pageId))
  } catch {
    // Non-critical metric
  }
}

/* ============================================================
   SYARAT KOMISI GRUP (60 HARI / 50 ANGGOTA AKTIF, Rp 100/ANGGOTA)
   & KOMISI HALAMAN (60 HARI, BERBASIS VIEW ALA YOUTUBE)
   ============================================================ */

export async function getExtendedAdminRates() {
  const [
    dailyLogin,
    groupPerActiveMember,
    pagePer1kViews,
    groupMinAgeDays,
    groupMinActiveMembers,
    pageMinAgeDays,
  ] = await Promise.all([
    getSettingInt('daily_login_commission', 500),
    getSettingInt('group_rate_per_active_member', 100),
    getSettingInt('page_rate_per_1k_views', 5000),
    getSettingInt('group_min_age_days', 60),
    getSettingInt('group_min_active_members', 50),
    getSettingInt('page_min_age_days', 60),
  ])
  return {
    dailyLogin,
    groupPerActiveMember,
    pagePer1kViews,
    groupMinAgeDays,
    groupMinActiveMembers,
    pageMinAgeDays,
  }
}

export async function updateExtendedAdminRates(input: {
  dailyLogin: number
  groupPerActiveMember: number
  pagePer1kViews: number
  groupMinAgeDays?: number
  groupMinActiveMembers?: number
  pageMinAgeDays?: number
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
  if (input.groupMinActiveMembers !== undefined) {
    pairs.push(['group_min_active_members', Math.max(0, Math.floor(Number(input.groupMinActiveMembers) || 0))])
  }
  if (input.pageMinAgeDays !== undefined) {
    pairs.push(['page_min_age_days', Math.max(0, Math.floor(Number(input.pageMinAgeDays) || 0))])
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
  const todayStart = startOfTodayUtc()
  const msgs = groupIds.length
    ? await db
        .select({ groupId: groupMessages.groupId, senderId: groupMessages.senderId })
        .from(groupMessages)
        .where(and(inArray(groupMessages.groupId, groupIds), gte(groupMessages.createdAt, todayStart)))
    : []

  const activeByGroup = new Map<string, Set<string>>()
  for (const m of msgs) {
    if (!activeByGroup.has(m.groupId)) activeByGroup.set(m.groupId, new Set())
    activeByGroup.get(m.groupId)!.add(m.senderId)
  }

  return {
    rates,
    groups: myGroups.map((g) => {
      const ageDays = daysSince(g.createdAt)
      const activeMembers = activeByGroup.get(g.id)?.size ?? 0
      const eligible = ageDays >= rates.groupMinAgeDays || activeMembers >= rates.groupMinActiveMembers
      const estimatedAmount = activeMembers * rates.groupPerActiveMember
      return {
        id: g.id,
        name: g.name,
        ageDays,
        activeMembers,
        eligible,
        estimatedAmount,
        claimedToday: claimedSet.has(`group:${g.id}`),
      }
    }),
    pages: myPages.map((p) => {
      const ageDays = daysSince(p.createdAt)
      const eligible = ageDays >= rates.pageMinAgeDays
      const estimatedAmount = Math.floor((p.viewCount * rates.pagePer1kViews) / 1000)
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        ageDays,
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
  const msgs = await db
    .select({ senderId: groupMessages.senderId })
    .from(groupMessages)
    .where(and(eq(groupMessages.groupId, groupId), gte(groupMessages.createdAt, startOfTodayUtc())))
  const activeMembers = new Set(msgs.map((m) => m.senderId)).size

  if (ageDays < rates.groupMinAgeDays && activeMembers < rates.groupMinActiveMembers) {
    throw new Error(`Belum memenuhi syarat: umur grup ${ageDays}/${rates.groupMinAgeDays} hari dan anggota aktif harian ${activeMembers}/${rates.groupMinActiveMembers}.`)
  }

  const rate = rates.groupPerActiveMember
  const amount = activeMembers * rate
  if (amount <= 0) throw new Error('Belum ada anggota aktif harian yang mengirim pesan hari ini untuk dihitung.')

  const date = todayKey()
  await db.transaction(async (tx) => {
    await tx.insert(wallets).values({ userId: user.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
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
      .set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: new Date() })
      .where(eq(wallets.userId, user.id))

    await tx.insert(walletTransactions).values({
      id: makeId('tx'),
      userId: user.id,
      type: 'group_commission',
      amount,
      status: 'completed',
      referenceId: groupId,
      note: `Komisi grup ${group.name} (${activeMembers} anggota aktif × Rp${rate})`,
    })
  })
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
  if (ageDays < rates.pageMinAgeDays) {
    throw new Error(`Belum memenuhi syarat: umur halaman baru ${ageDays}/${rates.pageMinAgeDays} hari.`)
  }

  const [postCheck] = await db.select({ id: posts.id }).from(posts).where(eq(posts.pageId, pageId)).limit(1)
  if (!postCheck) {
    throw new Error('Halaman harus memiliki minimal 1 postingan.')
  }

  const ratePer1k = rates.pagePer1kViews
  const amount = Math.floor((page.viewCount * ratePer1k) / 1000)
  if (amount <= 0) {
    throw new Error(`View belum cukup untuk pencairan (saat ini ${page.viewCount} views, tarif Rp${ratePer1k}/1.000 views).`)
  }

  const date = todayKey()
  await db.transaction(async (tx) => {
    await tx.insert(wallets).values({ userId: user.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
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
      .set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: new Date() })
      .where(eq(wallets.userId, user.id))

    await tx.insert(walletTransactions).values({
      id: makeId('tx'),
      userId: user.id,
      type: 'page_commission',
      amount,
      status: 'completed',
      referenceId: pageId,
      note: `Komisi views halaman ${page.name} (${page.viewCount} views)`,
    })
  })
  return { amount }
}
