'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { getUserFollowStats } from '@/app/actions/follows'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { validateUsername } from '@/lib/username'
import {
  appSettings,
  bankAccounts,
  callLogs,
  chatGroups,
  commissionClaims,
  communityPages,
  groupMessages,
  mutedThreads,
  posts,
  textAds,
  userContacts,
  users,
  userSettings,
  wallets,
  walletTransactions,
} from '@/lib/db/schema'

function todayKey() {
  return new Date().toISOString().slice(0, 10)
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`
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

export async function isCurrentUserAdmin(): Promise<boolean> {
  const user = await requireUser()
  const admins = getAdminEmails()
  return admins.length > 0 && admins.includes(user.email.toLowerCase())
}

async function requireAdmin() {
  const user = await requireUser()
  const admins = getAdminEmails()
  if (!admins.includes(user.email.toLowerCase())) {
    throw new Error('Akses khusus admin')
  }
  return user
}

async function ensureWallet(userId: string) {
  await db
    .insert(wallets)
    .values({ userId, balance: 0, lastLoginClaimDate: '' })
    .onConflictDoNothing()
  const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, userId))
  return wallet
}

async function getNumericSetting(key: string, fallback: number): Promise<number> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key))
  if (!row) return fallback
  const parsed = Number.parseInt(row.value, 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

/* ============================================================
   1. SINKRON KONTAK PONSEL
   ============================================================ */

export type ContactItem = {
  id: string
  displayName: string
  phone: string
  email: string
  matchedUserId: string | null
  matchedUserName: string | null
  matchedUserImage: string | null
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

function canonicalPhoneKey(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('62')) return `0${digits.slice(2)}`
  return digits
}

async function resolveMatchedUsers(
  currentUserId: string,
  entries: Array<{ phone: string; email: string }>,
): Promise<{ matchedByEmail: Map<string, string>; matchedByPhone: Map<string, string> }> {
  const emailSet = new Set<string>()
  const phoneCandidatesSet = new Set<string>()

  for (const e of entries) {
    if (e.email) emailSet.add(e.email.trim().toLowerCase())
    if (e.phone) {
      for (const c of buildPhoneCandidates(e.phone)) phoneCandidatesSet.add(c)
    }
  }

  const matchedByEmail = new Map<string, string>()
  const emails = Array.from(emailSet)
  if (emails.length > 0) {
    const found = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(inArray(sql`lower(${users.email})`, emails))
    for (const u of found) {
      if (u.id !== currentUserId) matchedByEmail.set(u.email.toLowerCase(), u.id)
    }
  }

  const matchedByPhone = new Map<string, string>()
  const phoneCandidates = Array.from(phoneCandidatesSet)
  if (phoneCandidates.length > 0) {
    const foundSettings = await db
      .select({ userId: userSettings.userId, phone: userSettings.phone })
      .from(userSettings)
      .where(inArray(userSettings.phone, phoneCandidates))
    for (const s of foundSettings) {
      if (s.userId !== currentUserId && s.phone) {
        for (const variant of buildPhoneCandidates(s.phone)) {
          matchedByPhone.set(variant, s.userId)
        }
        const canon = canonicalPhoneKey(s.phone)
        if (canon) matchedByPhone.set(canon, s.userId)
      }
    }
  }

  return { matchedByEmail, matchedByPhone }
}

function findPhoneMatch(phone: string, matchedByPhone: Map<string, string>): string | undefined {
  if (!phone) return undefined
  const direct = matchedByPhone.get(phone)
  if (direct) return direct
  const canon = canonicalPhoneKey(phone)
  if (canon && matchedByPhone.has(canon)) return matchedByPhone.get(canon)
  for (const variant of buildPhoneCandidates(phone)) {
    const hit = matchedByPhone.get(variant)
    if (hit) return hit
  }
  return undefined
}

export async function getContacts(): Promise<ContactItem[]> {
  const user = await requireUser()
  const rows = await db
    .select()
    .from(userContacts)
    .where(eq(userContacts.ownerId, user.id))
    .orderBy(desc(userContacts.createdAt))
    .limit(500)

  // Re-match kontak yang sebelumnya belum terdaftar (bila pengguna baru saja mendaftar)
  const unmatched = rows.filter((r) => !r.matchedUserId && (r.phone || r.email))
  if (unmatched.length > 0) {
    const { matchedByEmail, matchedByPhone } = await resolveMatchedUsers(
      user.id,
      unmatched.map((r) => ({ phone: r.phone, email: r.email })),
    )
    const updates: Array<Promise<unknown>> = []
    for (const row of unmatched) {
      const hit =
        (row.email ? matchedByEmail.get(row.email.toLowerCase()) : undefined) ??
        findPhoneMatch(row.phone, matchedByPhone) ??
        null
      if (hit) {
        row.matchedUserId = hit
        updates.push(
          db
            .update(userContacts)
            .set({ matchedUserId: hit })
            .where(and(eq(userContacts.id, row.id), eq(userContacts.ownerId, user.id))),
        )
      }
    }
    if (updates.length > 0) await Promise.all(updates)
  }

  const matchedIds = Array.from(
    new Set(rows.map((r) => r.matchedUserId).filter((v): v is string => Boolean(v))),
  )
  const matchedUsers = matchedIds.length
    ? await db
        .select({ id: users.id, name: users.name, image: users.image })
        .from(users)
        .where(inArray(users.id, matchedIds))
    : []
  const userMap = new Map(matchedUsers.map((u) => [u.id, { name: u.name, image: u.image ?? null }]))

  return rows.map((r) => {
    const matchedUser = r.matchedUserId ? userMap.get(r.matchedUserId) : undefined
    return {
      id: r.id,
      displayName: r.displayName,
      phone: r.phone,
      email: r.email,
      matchedUserId: r.matchedUserId,
      matchedUserName: matchedUser?.name ?? null,
      matchedUserImage: matchedUser?.image ?? null,
    }
  })
}

export async function syncContacts(
  entries: Array<{ name: string; phone?: string; email?: string }>,
): Promise<{ added: number; matched: number }> {
  const user = await requireUser()
  if (!Array.isArray(entries) || entries.length === 0) return { added: 0, matched: 0 }

  const clean = entries
    .slice(0, 500)
    .map((e) => ({
      name: (e.name ?? '').trim().slice(0, 120),
      phone: (e.phone ?? '').replace(/[^\d+]/g, '').slice(0, 30),
      email: (e.email ?? '').trim().toLowerCase().slice(0, 160),
    }))
    .filter((e) => e.name || e.phone || e.email)

  const [{ matchedByEmail, matchedByPhone }, existingRows] = await Promise.all([
    resolveMatchedUsers(user.id, clean),
    db
      .select({
        id: userContacts.id,
        phone: userContacts.phone,
        email: userContacts.email,
        displayName: userContacts.displayName,
        matchedUserId: userContacts.matchedUserId,
      })
      .from(userContacts)
      .where(eq(userContacts.ownerId, user.id)),
  ])

  const existingByPhone = new Map<string, (typeof existingRows)[number]>()
  const existingByEmail = new Map<string, (typeof existingRows)[number]>()
  for (const row of existingRows) {
    if (row.phone) {
      const key = canonicalPhoneKey(row.phone)
      if (key) existingByPhone.set(key, row)
    }
    if (row.email) {
      existingByEmail.set(row.email.toLowerCase(), row)
    }
  }

  let added = 0
  let matched = 0

  for (const item of clean) {
    const matchedUserId =
      (item.email ? matchedByEmail.get(item.email) : undefined) ??
      findPhoneMatch(item.phone, matchedByPhone) ??
      null

    if (matchedUserId) matched += 1

    const phoneKey = canonicalPhoneKey(item.phone)
    const existing =
      (phoneKey ? existingByPhone.get(phoneKey) : undefined) ??
      (item.email ? existingByEmail.get(item.email) : undefined)

    if (existing) {
      const nextName = item.name || existing.displayName || item.email || item.phone
      const nextMatched = matchedUserId ?? existing.matchedUserId
      if (nextName !== existing.displayName || nextMatched !== existing.matchedUserId) {
        await db
          .update(userContacts)
          .set({ displayName: nextName, matchedUserId: nextMatched })
          .where(and(eq(userContacts.id, existing.id), eq(userContacts.ownerId, user.id)))
      }
      continue
    }

    const newRow = {
      id: makeId('cnt'),
      ownerId: user.id,
      displayName: item.name || item.email || item.phone,
      phone: item.phone,
      email: item.email,
      matchedUserId,
    }
    await db.insert(userContacts).values(newRow)
    if (phoneKey) existingByPhone.set(phoneKey, newRow)
    if (item.email) existingByEmail.set(item.email, newRow)
    added += 1
  }

  return { added, matched }
}

export async function deleteContact(contactId: string) {
  const user = await requireUser()
  await db
    .delete(userContacts)
    .where(and(eq(userContacts.id, contactId), eq(userContacts.ownerId, user.id)))
}

/* ============================================================
   2. PANGGILAN SUARA & VIDEO
   ============================================================ */

export async function startCallLog(params: {
  calleeId: string
  conversationId?: string
  callType: 'voice' | 'video'
}): Promise<string> {
  const user = await requireUser()
  const id = makeId('call')
  await db.insert(callLogs).values({
    id,
    callerId: user.id,
    calleeId: params.calleeId,
    conversationId: params.conversationId ?? null,
    callType: params.callType === 'video' ? 'video' : 'voice',
    status: 'started',
    durationSeconds: 0,
  })
  return id
}

export async function endCallLog(callId: string, durationSeconds: number) {
  const user = await requireUser()
  const safeDuration = Math.max(0, Math.min(86400, Math.floor(durationSeconds)))
  await db
    .update(callLogs)
    .set({ status: 'ended', durationSeconds: safeDuration })
    .where(and(eq(callLogs.id, callId), eq(callLogs.callerId, user.id)))
}

export async function getRecentCallLogs() {
  const user = await requireUser()
  return db
    .select()
    .from(callLogs)
    .where(or(eq(callLogs.callerId, user.id), eq(callLogs.calleeId, user.id)))
    .orderBy(desc(callLogs.createdAt))
    .limit(30)
}

/* ============================================================
   3. MODE SILENT CHAT / GRUP
   ============================================================ */

export async function getMutedIds(threadType: 'conversation' | 'group'): Promise<string[]> {
  try {
  const user = await requireUser()
  const rows = await db
    .select({ threadId: mutedThreads.threadId })
    .from(mutedThreads)
    .where(and(eq(mutedThreads.userId, user.id), eq(mutedThreads.threadType, threadType)))
  return rows.map((r) => r.threadId)
  } catch {
    return []
  }
}

export async function toggleMuteThread(
  threadType: 'conversation' | 'group',
  threadId: string,
): Promise<{ muted: boolean }> {
  const user = await requireUser()
  const [existing] = await db
    .select({ id: mutedThreads.id })
    .from(mutedThreads)
    .where(
      and(
        eq(mutedThreads.userId, user.id),
        eq(mutedThreads.threadType, threadType),
        eq(mutedThreads.threadId, threadId),
      ),
    )

  if (existing) {
    await db.delete(mutedThreads).where(eq(mutedThreads.id, existing.id))
    return { muted: false }
  }

  await db.insert(mutedThreads).values({
    id: makeId('mute'),
    userId: user.id,
    threadType,
    threadId,
  })
  return { muted: true }
}

/* ============================================================
   5. PENGATURAN APLIKASI
   ============================================================ */

export type UserSettingsData = {
  name: string
  username: string
  email: string
  phone: string
  about: string
  lastSeenPrivacy: string
  photoPrivacy: string
  readReceipts: boolean
  notifyMessages: boolean
  notifyGroups: boolean
  notifyCalls: boolean
  globalSilent: boolean
  enterToSend: boolean
  fontSize: string
}

export async function getUserSettings(): Promise<UserSettingsData> {
  const user = await requireUser()
  const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id))
  return {
    name: user.name,
    username: row?.username ?? '',
    email: user.email,
    phone: row?.phone ?? '',
    about: (row?.about ?? 'Halo! Saya menggunakan CuitCuit.').replace(/halochat/gi, 'CuitCuit'),
    lastSeenPrivacy: 'everyone',
    photoPrivacy: 'everyone',
    readReceipts: true,
    notifyMessages: row?.notifyMessages ?? true,
    notifyGroups: row?.notifyGroups ?? true,
    notifyCalls: row?.notifyCalls ?? true,
    globalSilent: row?.globalSilent ?? false,
    enterToSend: row?.enterToSend ?? true,
    fontSize: row?.fontSize ?? 'normal',
  }
}

export async function updateUserSettings(input: Partial<UserSettingsData>) {
  const user = await requireUser()

  const [existingSettings] = await db
    .select({ username: userSettings.username })
    .from(userSettings)
    .where(eq(userSettings.userId, user.id))

  let nextUsername = existingSettings?.username ?? ''
  if (input.username !== undefined) {
    const check = validateUsername(input.username, 'user')
    if (!check.ok) throw new Error(check.error)
    nextUsername = check.value
    if (nextUsername) {
      const taken = await pool.query<{ userId: string }>(
        `SELECT "userId" FROM "user_settings" WHERE lower("username") = lower($1) AND "userId" <> $2 LIMIT 1`,
        [nextUsername, user.id],
      )
      if (taken.rows.length > 0) {
        throw new Error(`Username "@${nextUsername}" sudah digunakan akun lain.`)
      }
    }
  }

  if (input.name && input.name.trim()) {
    await db
      .update(users)
      .set({ name: input.name.trim().slice(0, 80), updatedAt: new Date() })
      .where(eq(users.id, user.id))
  }

  const values = {
    userId: user.id,
    username: nextUsername,
    phone: (input.phone ?? '').replace(/[^\d+]/g, '').slice(0, 30),
    about: (input.about ?? 'Halo! Saya menggunakan CuitCuit.').replace(/halochat/gi, 'CuitCuit').trim().slice(0, 180),
    lastSeenPrivacy: 'everyone',
    photoPrivacy: 'everyone',
    readReceipts: true,
    notifyMessages: Boolean(input.notifyMessages ?? true),
    notifyGroups: Boolean(input.notifyGroups ?? true),
    notifyCalls: Boolean(input.notifyCalls ?? true),
    globalSilent: Boolean(input.globalSilent ?? false),
    enterToSend: Boolean(input.enterToSend ?? true),
    fontSize: ['small', 'normal', 'large'].includes(input.fontSize ?? '')
      ? input.fontSize!
      : 'normal',
    updatedAt: new Date(),
  }

  await db
    .insert(userSettings)
    .values(values)
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: values,
    })

  return { ok: true }
}

/* ============================================================
   6, 7, 8, 9. KOMISI, DOMPET, DEPOSIT, PENARIKAN, TRANSFER/GIFT
   ============================================================ */

export async function getCommissionSettings() {
  const [dailyLogin, activeGroup, activePage] = await Promise.all([
    getNumericSetting('daily_login_commission', 500),
    getNumericSetting('active_group_commission', 1000),
    getNumericSetting('active_page_commission', 1500),
  ])
  return { dailyLogin, activeGroup, activePage }
}

const DEPOSIT_PAYMENT_TIMEOUT_MS = 30 * 60 * 1000

async function expireUnpaidDeposits(userId?: string) {
  const cutoff = new Date(Date.now() - DEPOSIT_PAYMENT_TIMEOUT_MS)
  const whereClause = userId
    ? and(
        eq(walletTransactions.userId, userId),
        eq(walletTransactions.type, 'deposit'),
        eq(walletTransactions.status, 'awaiting_payment'),
        lt(walletTransactions.createdAt, cutoff),
      )
    : and(
        eq(walletTransactions.type, 'deposit'),
        eq(walletTransactions.status, 'awaiting_payment'),
        lt(walletTransactions.createdAt, cutoff),
      )
  await db
    .update(walletTransactions)
    .set({ status: 'cancelled' })
    .where(whereClause)
}

export async function getWalletOverview() {
  const user = await requireUser()
  const wallet = await ensureWallet(user.id)
  await expireUnpaidDeposits(user.id)
  const [rates, transactions, myGroups, myPages, todayClaims] = await Promise.all([
    getCommissionSettings(),
    db
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.userId, user.id))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(50),
    db.select().from(chatGroups).where(eq(chatGroups.ownerId, user.id)),
    db.select().from(communityPages).where(eq(communityPages.ownerId, user.id)),
    db
      .select()
      .from(commissionClaims)
      .where(and(eq(commissionClaims.userId, user.id), eq(commissionClaims.claimDate, todayKey()))),
  ])

  const claimedSet = new Set(todayClaims.map((c) => `${c.targetType}:${c.targetId}`))

  return {
    balance: wallet?.balance ?? 0,
    coinBalance: wallet?.coinBalance ?? 0,
    loginClaimedToday: claimedSet.has('login:daily'),
    rates,
    transactions,
    groups: myGroups.map((g) => ({
      id: g.id,
      name: g.name,
      claimedToday: claimedSet.has(`group:${g.id}`),
    })),
    pages: myPages.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      claimedToday: claimedSet.has(`page:${p.id}`),
    })),
  }
}

export async function claimDailyLoginCommission() {
  const user = await requireUser()
  await ensureFeatureTables()
  const amount = await getNumericSetting('daily_login_commission', 50)
  const date = todayKey()
  if (amount <= 0) throw new Error('Bonus login harian sedang dinonaktifkan admin.')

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
        targetType: 'login',
        targetId: 'daily',
        claimDate: date,
        amount,
      })
      .onConflictDoNothing()
      .returning()

    if (!inserted) throw new Error('Bonus login hari ini sudah diklaim.')

    await tx
      .update(wallets)
      .set({
        coinBalance: sql`${wallets.coinBalance} + ${amount}`,
        lastLoginClaimDate: date,
        updatedAt: new Date(),
      })
      .where(eq(wallets.userId, user.id))
  })

  await pool.query(
    `INSERT INTO "coin_transactions"
      ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
     VALUES ($1, $2, 'daily_login_coin', NULL, 'Bonus Login Harian', $3, 0, 0, 'Bonus Harian', '', $4, 'completed', NOW())`,
    [makeId('ctx'), user.id, amount, `Bonus login harian (${date})`],
  )

  return { amount }
}

export async function claimGroupCommission(groupId: string) {
  const user = await requireUser()
  const [group] = await db
    .select()
    .from(chatGroups)
    .where(and(eq(chatGroups.id, groupId), eq(chatGroups.ownerId, user.id)))
  if (!group) throw new Error('Grup tidak ditemukan atau Anda bukan pemiliknya.')

  const [activity] = await db
    .select({ id: groupMessages.id })
    .from(groupMessages)
    .where(eq(groupMessages.groupId, groupId))
    .limit(1)
  if (!activity) throw new Error('Grup belum memiliki aktivitas pesan.')

  const amount = await getNumericSetting('active_group_commission', 1000)
  if (amount <= 0) throw new Error('Komisi grup aktif sedang dinonaktifkan.')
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
      note: `Komisi grup aktif: ${group.name}`,
    })
  })

  return { amount }
}

export async function claimPageCommission(pageId: string) {
  const user = await requireUser()
  const [page] = await db
    .select()
    .from(communityPages)
    .where(and(eq(communityPages.id, pageId), eq(communityPages.ownerId, user.id)))
  if (!page) throw new Error('Halaman tidak ditemukan atau Anda bukan pemiliknya.')

  const [activity] = await db
    .select({ id: posts.id })
    .from(posts)
    .where(eq(posts.pageId, pageId))
    .limit(1)
  if (!activity) throw new Error('Status belum memiliki postingan aktif.')

  const amount = await getNumericSetting('active_page_commission', 1500)
  if (amount <= 0) throw new Error('Komisi halaman aktif sedang dinonaktifkan.')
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
      note: `Komisi status aktif: ${page.name}`,
    })
  })

  return { amount }
}


export type DepositDestinationSettings = {
  bankName: string
  accountNumber: string
  accountHolder: string
  supportContact: string
  depositEnabled: boolean
}

export async function isDepositEnabled(): Promise<boolean> {
  await ensureFeatureTables()
  const res = await pool.query<{ value: string }>(
    `SELECT "value" FROM "app_settings" WHERE "key" = 'deposit_enabled' LIMIT 1`,
  )
  const raw = res.rows[0]?.value?.trim().toLowerCase()
  if (raw === 'false' || raw === '0') return false
  return true
}

export async function setDepositEnabled(enabled: boolean) {
  await requireAdmin()
  await ensureFeatureTables()
  const value = enabled ? 'true' : 'false'
  await db
    .insert(appSettings)
    .values({ key: 'deposit_enabled', value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    })
  return { ok: true, depositEnabled: Boolean(enabled) }
}

export async function getDepositDestinationSettings(): Promise<DepositDestinationSettings> {
  await ensureFeatureTables()
  const keys = [
    'deposit_bank_name',
    'deposit_account_number',
    'deposit_account_holder',
    'deposit_support_contact',
    'deposit_enabled',
  ]
  const res = await pool.query<{ key: string; value: string }>(
    `SELECT "key", "value" FROM "app_settings" WHERE "key" = ANY($1::text[])`,
    [keys],
  )
  const map = new Map(res.rows.map((r) => [r.key, r.value]))
  const rawEnabled = map.get('deposit_enabled')?.trim().toLowerCase()
  return {
    bankName: map.get('deposit_bank_name') ?? '',
    accountNumber: map.get('deposit_account_number') ?? '',
    accountHolder: map.get('deposit_account_holder') ?? '',
    supportContact: map.get('deposit_support_contact') ?? '',
    depositEnabled: rawEnabled === 'false' || rawEnabled === '0' ? false : true,
  }
}

export async function updateDepositDestinationSettings(
  input: Omit<DepositDestinationSettings, 'depositEnabled'> & { depositEnabled?: boolean },
) {
  await requireAdmin()
  await ensureFeatureTables()
  const entries: Array<[string, string]> = [
    ['deposit_bank_name', input.bankName.trim().slice(0, 80)],
    ['deposit_account_number', input.accountNumber.trim().slice(0, 80)],
    ['deposit_account_holder', input.accountHolder.trim().slice(0, 100)],
    ['deposit_support_contact', input.supportContact.trim().slice(0, 120)],
  ]
  if (typeof input.depositEnabled === 'boolean') {
    entries.push(['deposit_enabled', input.depositEnabled ? 'true' : 'false'])
  }
  for (const [key, value] of entries) {
    await db
      .insert(appSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      })
  }
  return { ok: true }
}

export async function requestDeposit(input: { amount: number; method: string; note?: string }) {
  const user = await requireUser()
  const enabled = await isDepositEnabled()
  if (!enabled) {
    throw new Error('Fitur deposit sedang dinonaktifkan sementara oleh admin.')
  }
  const amount = Math.floor(Number(input.amount))
  if (!Number.isFinite(amount) || amount < 1000) {
    throw new Error('Minimal deposit Rp1.000.')
  }
  await ensureWallet(user.id)
  await expireUnpaidDeposits(user.id)
  const txId = makeId('dep')
  const expiresAt = new Date(Date.now() + DEPOSIT_PAYMENT_TIMEOUT_MS)
  await db.insert(walletTransactions).values({
    id: txId,
    userId: user.id,
    type: 'deposit',
    amount,
    status: 'awaiting_payment',
    method: input.method.trim().slice(0, 60) || 'Transfer Bank',
    note: (input.note ?? '').trim().slice(0, 200),
  })
  return { ok: true, txId, expiresAt: expiresAt.toISOString(), status: 'awaiting_payment' as const }
}

export async function confirmDepositPayment(txId: string) {
  const user = await requireUser()
  await expireUnpaidDeposits(user.id)
  const [row] = await db
    .select()
    .from(walletTransactions)
    .where(and(
      eq(walletTransactions.id, txId),
      eq(walletTransactions.userId, user.id),
      eq(walletTransactions.type, 'deposit'),
    ))
    .limit(1)
  if (!row) throw new Error('Transaksi deposit tidak ditemukan.')
  if (row.status === 'cancelled') {
    throw new Error('Batas waktu pembayaran telah habis. Transaksi otomatis dibatalkan.')
  }
  if (row.status !== 'awaiting_payment') {
    return { ok: true, status: row.status }
  }
  await db
    .update(walletTransactions)
    .set({ status: 'pending' })
    .where(eq(walletTransactions.id, txId))
  return { ok: true, status: 'pending' as const }
}

export async function cancelDepositRequest(txId: string) {
  const user = await requireUser()
  await db
    .update(walletTransactions)
    .set({ status: 'cancelled' })
    .where(and(
      eq(walletTransactions.id, txId),
      eq(walletTransactions.userId, user.id),
      eq(walletTransactions.type, 'deposit'),
      eq(walletTransactions.status, 'awaiting_payment'),
    ))
  return { ok: true }
}

export async function requestWithdraw(input: {
  amount: number
  method: string
  destination: string
  note?: string
  pin?: string
}) {
  const user = await requireUser()
  const { assertWithdrawPinIfRequired } = await import('@/lib/security-pin')
  await assertWithdrawPinIfRequired(user.id, input.pin)
  const amount = Math.floor(Number(input.amount))
  if (!Number.isFinite(amount) || amount < 10000) {
    throw new Error('Minimal penarikan Rp10.000.')
  }
  if (!input.destination.trim()) {
    throw new Error('Nomor rekening / e-wallet tujuan wajib diisi.')
  }

  await ensureFeatureTables()
  const destDigits = input.destination.replace(/[^\d]/g, '')
  if (destDigits) {
    const userBanks = await db
      .select({ accountNumber: bankAccounts.accountNumber, isActive: bankAccounts.isActive })
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, user.id))
    const matched = userBanks.find((b) => destDigits.startsWith(b.accountNumber) || b.accountNumber === destDigits)
    if (matched && !matched.isActive) {
      throw new Error('Rekening tujuan sedang dinonaktifkan. Aktifkan kembali di tab Rekening atau pilih rekening aktif lain.')
    }
  }

  await db.transaction(async (tx) => {
    await tx.insert(wallets).values({ userId: user.id, balance: 0, coinBalance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
    const [debited] = await tx
      .update(wallets)
      .set({ balance: sql`${wallets.balance} - ${amount}`, updatedAt: new Date() })
      .where(and(eq(wallets.userId, user.id), gte(wallets.balance, amount)))
      .returning({ balance: wallets.balance })
    if (!debited) {
      throw new Error('Saldo tidak mencukupi untuk penarikan.')
    }

    await tx.insert(walletTransactions).values({
      id: makeId('wd'),
      userId: user.id,
      type: 'withdraw',
      amount: -amount,
      status: 'pending',
      method: input.method.trim().slice(0, 60) || 'Bank/E-Wallet',
      destination: input.destination.trim().slice(0, 120),
      note: (input.note ?? '').trim().slice(0, 200),
    })
  })
  return { ok: true }
}

export async function sendTransferOrGift(input: {
  recipientEmail: string
  amount: number
  kind: 'transfer' | 'gift'
  giftLabel?: string
  note?: string
}) {
  const user = await requireUser()
  const minGiftCoins = Math.max(1, await getNumericSetting('min_gift_coins', 2))
  const amount = Math.floor(Number(input.amount))
  if (!Number.isFinite(amount) || amount < minGiftCoins) {
    throw new Error(`Minimal nominal ${minGiftCoins.toLocaleString('id-ID')} Koin.`)
  }
  const email = input.recipientEmail.trim().toLowerCase()
  if (!email) throw new Error('Email penerima wajib diisi.')
  if (email === user.email.toLowerCase()) throw new Error('Tidak dapat mengirim ke diri sendiri.')

  const [recipient] = await db.select().from(users).where(eq(users.email, email))
  if (!recipient) throw new Error('Pengguna dengan email tersebut tidak ditemukan.')

  const label = input.kind === 'gift' ? `Gift ${input.giftLabel || 'Spesial'}` : 'Transfer'

  await db.transaction(async (tx) => {
    await tx.insert(wallets).values({ userId: user.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
    await tx.insert(wallets).values({ userId: recipient.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()

    const [debited] = await tx
      .update(wallets)
      .set({ coinBalance: sql`${wallets.coinBalance} - ${amount}`, updatedAt: new Date() })
      .where(and(eq(wallets.userId, user.id), gte(wallets.coinBalance, amount)))
      .returning({ coinBalance: wallets.coinBalance })
    if (!debited) {
      throw new Error('Saldo tidak mencukupi.')
    }

    await tx
      .update(wallets)
      .set({ coinBalance: sql`${wallets.coinBalance} + ${amount}`, updatedAt: new Date() })
      .where(eq(wallets.userId, recipient.id))

    const suffix = input.note?.trim() ? ` — ${input.note.trim().slice(0, 120)}` : ''
    await tx.insert(walletTransactions).values([
      {
        id: makeId('tx'),
        userId: user.id,
        type: input.kind === 'gift' ? 'gift_out' : 'transfer_out',
        amount: -amount,
        status: 'completed',
        referenceId: recipient.id,
        destination: recipient.email,
        note: `${label} ke ${recipient.name}${suffix}`,
      },
      {
        id: makeId('tx'),
        userId: recipient.id,
        type: input.kind === 'gift' ? 'gift_in' : 'transfer_in',
        amount,
        status: 'completed',
        referenceId: user.id,
        destination: user.email,
        note: `${label} dari ${user.name}${suffix}`,
      },
    ])
  })

  return { ok: true, recipientName: recipient.name }
}

/* ============================================================
   ADMIN PANEL
   ============================================================ */

export async function updateCommissionSettings(input: {
  dailyLogin: number
  activeGroup: number
  activePage: number
}) {
  await requireAdmin()
  const pairs = [
    ['daily_login_commission', Math.max(0, Math.floor(Number(input.dailyLogin) || 0))],
    ['active_group_commission', Math.max(0, Math.floor(Number(input.activeGroup) || 0))],
    ['active_page_commission', Math.max(0, Math.floor(Number(input.activePage) || 0))],
  ] as const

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

export async function getAdDiscounts(): Promise<Record<string, number>> {
  const keys = [1, 3, 7, 14, 30]
  const values = await Promise.all(keys.map((d) => getNumericSetting(`ad_discount_${d}`, 0)))
  const out: Record<string, number> = {}
  keys.forEach((d, idx) => {
    out[String(d)] = Math.min(100, Math.max(0, values[idx] ?? 0))
  })
  return out
}

export async function getAdminOverview() {
  await requireAdmin()
  await expireOverdueTextAds()
  const [rates, adCost, adTargetPerDay, adDiscounts, pendingTx, ads] = await Promise.all([
    getCommissionSettings(),
    getNumericSetting('ad_cost', 10000),
    getNumericSetting('ad_target_impressions_per_day', 1000),
    getAdDiscounts(),
    db
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.status, 'pending'))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(100),
    db.select().from(textAds).orderBy(desc(textAds.createdAt)).limit(100),
  ])

  const userIds = Array.from(new Set([...pendingTx.map((t) => t.userId), ...ads.map((a) => a.ownerId)]))
  const relatedUsers = userIds.length
    ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, userIds))
    : []
  const userMap = new Map(relatedUsers.map((u) => [u.id, u]))

  return {
    rates,
    adCost,
    adTargetPerDay,
    adDiscounts,
    pendingTransactions: pendingTx.map((t) => ({
      ...t,
      userName: userMap.get(t.userId)?.name ?? 'Pengguna',
      userEmail: userMap.get(t.userId)?.email ?? '-',
    })),
    ads: ads.map((a) => ({
      ...a,
      ownerName: userMap.get(a.ownerId)?.name ?? 'Pengguna',
      ownerEmail: userMap.get(a.ownerId)?.email ?? '-',
    })),
  }
}

export async function reviewWalletTransaction(txId: string, decision: 'approve' | 'reject') {
  await requireAdmin()
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.id, txId))
      .for('update')
    if (!row || row.status !== 'pending') throw new Error('Transaksi sudah diproses.')

    const nextStatus = decision === 'approve' ? 'completed' : 'rejected'
    const [updated] = await tx
      .update(walletTransactions)
      .set({ status: nextStatus })
      .where(and(eq(walletTransactions.id, txId), eq(walletTransactions.status, 'pending')))
      .returning({ id: walletTransactions.id })
    if (!updated) throw new Error('Transaksi sudah diproses.')

    if (decision === 'approve' && row.type === 'deposit') {
      await tx.insert(wallets).values({ userId: row.userId, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
      await tx
        .update(wallets)
        .set({ balance: sql`${wallets.balance} + ${Math.abs(row.amount)}`, updatedAt: new Date() })
        .where(eq(wallets.userId, row.userId))
    } else if (decision === 'reject' && row.type === 'withdraw') {
      const refund = Math.abs(row.amount)
      await tx
        .update(wallets)
        .set({ balance: sql`${wallets.balance} + ${refund}`, updatedAt: new Date() })
        .where(eq(wallets.userId, row.userId))
    }
  })
  return { ok: true }
}

/* ============================================================
   10. IKLAN TEKS (PRIBADI, GRUP, FANSPAGE)
   ============================================================ */

export type TextAdItem = {
  id: string
  ownerId: string
  title: string
  body: string
  targetUrl: string
  placement: string
  cost: number
  durationDays: number
  targetImpressions: number
  impressions: number
  editCount: number
  approvedAt: Date | null
  expiresAt: Date | null
  status: string
  createdAt: Date
}

export async function getAdCost(): Promise<number> {
  await ensureFeatureTables()
  return getNumericSetting('ad_cost', 10000)
}

export async function getAdPackageConfig(): Promise<{
  baseCostPerDay: number
  baseImpressionsPerDay: number
  discounts: Record<string, number>
}> {
  await ensureFeatureTables()
  const [baseCostPerDay, baseImpressionsPerDay, discounts] = await Promise.all([
    getNumericSetting('ad_cost', 10000),
    getNumericSetting('ad_target_impressions_per_day', 1000),
    getAdDiscounts(),
  ])
  return { baseCostPerDay, baseImpressionsPerDay, discounts }
}

export async function updateAdCost(
  cost: number,
  targetImpressionsPerDay?: number,
  discounts?: Record<string, number>,
) {
  await requireAdmin()
  const parsed = Math.max(0, Math.floor(Number(cost) || 0))
  await db
    .insert(appSettings)
    .values({ key: 'ad_cost', value: String(parsed), updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: String(parsed), updatedAt: new Date() },
    })
  let parsedTarget: number | undefined
  if (targetImpressionsPerDay !== undefined) {
    parsedTarget = Math.max(1, Math.floor(Number(targetImpressionsPerDay) || 1000))
    await db
      .insert(appSettings)
      .values({ key: 'ad_target_impressions_per_day', value: String(parsedTarget), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: String(parsedTarget), updatedAt: new Date() },
      })
  }
  const savedDiscounts: Record<string, number> = {}
  if (discounts) {
    for (const days of [1, 3, 7, 14, 30]) {
      const pct = Math.min(100, Math.max(0, Math.floor(Number(discounts[String(days)]) || 0)))
      savedDiscounts[String(days)] = pct
      await db
        .insert(appSettings)
        .values({ key: `ad_discount_${days}`, value: String(pct), updatedAt: new Date() })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: String(pct), updatedAt: new Date() },
        })
    }
  }
  return { ok: true, adCost: parsed, adTargetPerDay: parsedTarget, adDiscounts: savedDiscounts }
}

export async function getCurrentWalletBalance(): Promise<number> {
  const user = await requireUser()
  const wallet = await ensureWallet(user.id)
  return wallet?.balance ?? 0
}


async function completeTextAdWithRefund(adId: string): Promise<{ refunded: number }> {
  let refunded = 0
  await db.transaction(async (tx) => {
    const [closed] = await tx
      .update(textAds)
      .set({ status: 'completed' })
      .where(and(eq(textAds.id, adId), or(eq(textAds.status, 'active'), eq(textAds.status, 'paused'))))
      .returning()

    if (!closed) return

    const hitTarget = closed.targetImpressions > 0 && closed.impressions >= closed.targetImpressions
    if (!hitTarget && closed.cost > 0 && closed.targetImpressions > 0) {
      const remaining = Math.max(0, closed.targetImpressions - closed.impressions)
      const amount = Math.max(0, Math.round((closed.cost * remaining) / closed.targetImpressions))
      if (amount > 0) {
        refunded = amount
        await tx.insert(wallets).values({ userId: closed.ownerId, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
        await tx
          .update(wallets)
          .set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: new Date() })
          .where(eq(wallets.userId, closed.ownerId))

        await tx.insert(walletTransactions).values({
          id: makeId('adref'),
          userId: closed.ownerId,
          type: 'ad_refund',
          amount,
          status: 'completed',
          referenceId: closed.id,
          note: `Refund sisa saldo iklan "${closed.title}" (durasi habis, tayangan ${closed.impressions.toLocaleString('id-ID')}/${closed.targetImpressions.toLocaleString('id-ID')})`,
        })
      }
    }
  })
  return { refunded }
}

function resolveTextAdExpiresAt(row: Pick<TextAdItem, 'expiresAt' | 'approvedAt' | 'createdAt' | 'durationDays'>): Date {
  if (row.expiresAt !== null) {
    return new Date(row.expiresAt)
  }
  const base = row.approvedAt ? new Date(row.approvedAt) : new Date(row.createdAt)
  const durationMs = Math.max(1, row.durationDays || 1) * 24 * 60 * 60 * 1000
  return new Date(base.getTime() + durationMs)
}

async function expireOverdueTextAds() {
  await ensureFeatureTables()
  const now = new Date()
  const rows = await db
    .select({
      id: textAds.id,
      durationDays: textAds.durationDays,
      targetImpressions: textAds.targetImpressions,
      impressions: textAds.impressions,
      approvedAt: textAds.approvedAt,
      expiresAt: textAds.expiresAt,
      createdAt: textAds.createdAt,
    })
    .from(textAds)
    .where(or(eq(textAds.status, 'active'), eq(textAds.status, 'paused')))

  for (const row of rows) {
    const expired = resolveTextAdExpiresAt(row).getTime() <= now.getTime()
    const hitTarget = row.targetImpressions > 0 && row.impressions >= row.targetImpressions
    if (expired || hitTarget) {
      await completeTextAdWithRefund(row.id)
    }
  }
}

export async function getActiveAds(placement: 'personal' | 'group' | 'fanspage'): Promise<TextAdItem[]> {
  if (placement === 'personal') return []
  try {
    await expireOverdueTextAds()
    const now = new Date()
    const rows = await db
      .select()
      .from(textAds)
      .where(
        and(
          eq(textAds.status, 'active'),
          or(eq(textAds.placement, placement), eq(textAds.placement, 'all')),
        ),
      )
      .orderBy(desc(textAds.createdAt))
      .limit(20)

    const valid: TextAdItem[] = []
    for (const row of rows) {
      const expired = resolveTextAdExpiresAt(row).getTime() <= now.getTime()
      const hitTarget = row.targetImpressions > 0 && row.impressions >= row.targetImpressions
      if (expired || hitTarget) {
        await completeTextAdWithRefund(row.id)
        continue
      }
      valid.push(row)
    }

    if (valid.length > 0) {
      const served = valid[0]
      const nextCount = served.impressions + 1
      const nextStatus = served.targetImpressions > 0 && nextCount >= served.targetImpressions ? 'completed' : 'active'
      await db
        .update(textAds)
        .set({ impressions: nextCount, status: nextStatus })
        .where(eq(textAds.id, served.id))
      valid[0] = { ...served, impressions: nextCount, status: nextStatus }
    }

    return valid.slice(0, 5)
  } catch {
    return []
  }
}

export async function getMyAds(): Promise<TextAdItem[]> {
  const user = await requireUser()
  const now = new Date()
  const rows = await db
    .select()
    .from(textAds)
    .where(eq(textAds.ownerId, user.id))
    .orderBy(desc(textAds.createdAt))
    .limit(50)

  const updated: TextAdItem[] = []
  for (const row of rows) {
    if (row.status === 'active' || row.status === 'paused') {
      const expired = resolveTextAdExpiresAt(row).getTime() <= now.getTime()
      const hitTarget = row.targetImpressions > 0 && row.impressions >= row.targetImpressions
      if (expired || hitTarget) {
        await completeTextAdWithRefund(row.id)
        updated.push({ ...row, status: 'completed' })
        continue
      }
    }
    updated.push(row)
  }
  return updated
}

export async function createTextAd(input: {
  title: string
  body: string
  targetUrl?: string
  placement: 'personal' | 'group' | 'fanspage' | 'all'
  durationDays?: number
}) {
  const user = await requireUser()
  const title = input.title.trim().slice(0, 80)
  const body = input.body.trim().slice(0, 220)
  if (!title || !body) throw new Error('Judul dan isi iklan wajib diisi.')

  let safeUrl = ''
  if (input.targetUrl?.trim()) {
    const raw = input.targetUrl.trim()
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      safeUrl = raw.slice(0, 300)
    } else {
      throw new Error('URL tautan harus diawali http:// atau https://')
    }
  }

  const placement = ['personal', 'group', 'fanspage', 'all'].includes(input.placement)
    ? input.placement
    : 'all'

  const allowedDurations = [1, 3, 7, 14, 30]
  const durationDays = allowedDurations.includes(Number(input.durationDays))
    ? Number(input.durationDays)
    : 1

  const adId = makeId('ad')
  let chargedCost = 0
  let targetImpressions = 1000

  await db.transaction(async (tx) => {
    const [costRow] = await tx.select().from(appSettings).where(eq(appSettings.key, 'ad_cost'))
    const [targetRow] = await tx.select().from(appSettings).where(eq(appSettings.key, 'ad_target_impressions_per_day'))
    const [discountRow] = await tx.select().from(appSettings).where(eq(appSettings.key, `ad_discount_${durationDays}`))

    const parsedCost = costRow ? Number.parseInt(costRow.value, 10) : 10000
    const baseCostPerDay = Number.isFinite(parsedCost) && parsedCost >= 0 ? parsedCost : 10000

    const parsedTarget = targetRow ? Number.parseInt(targetRow.value, 10) : 1000
    const baseTargetPerDay = Number.isFinite(parsedTarget) && parsedTarget >= 1 ? parsedTarget : 1000

    const parsedDiscount = discountRow ? Number.parseInt(discountRow.value, 10) : 0
    const discountPct = Number.isFinite(parsedDiscount) ? Math.min(100, Math.max(0, parsedDiscount)) : 0

    const grossCost = baseCostPerDay * durationDays
    chargedCost = Math.max(0, Math.round((grossCost * (100 - discountPct)) / 100))
    targetImpressions = baseTargetPerDay * durationDays

    await tx.insert(wallets).values({ userId: user.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
    const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, user.id))

    if (chargedCost > 0) {
      if (!wallet || wallet.balance < chargedCost) {
        const formatted = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(chargedCost)
        throw new Error(`Saldo Rupiah tidak mencukupi untuk paket ${durationDays} hari (biaya ${formatted}). Silakan deposit di menu Dompet terlebih dahulu.`)
      }

      const [debited] = await tx
        .update(wallets)
        .set({ balance: sql`${wallets.balance} - ${chargedCost}`, updatedAt: new Date() })
        .where(and(eq(wallets.userId, user.id), gte(wallets.balance, chargedCost)))
        .returning({ balance: wallets.balance })
      if (!debited) {
        const formatted = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(chargedCost)
        throw new Error(`Saldo Rupiah tidak mencukupi untuk paket ${durationDays} hari (biaya ${formatted}). Silakan deposit di menu Dompet terlebih dahulu.`)
      }

      await tx.insert(walletTransactions).values({
        id: makeId('adpay'),
        userId: user.id,
        type: 'ad_payment',
        amount: -chargedCost,
        status: 'completed',
        referenceId: adId,
        note: `Biaya iklan (${durationDays} hari / ${targetImpressions.toLocaleString('id-ID')} tayangan): ${title}`,
      })
    }

    await tx.insert(textAds).values({
      id: adId,
      ownerId: user.id,
      title,
      body,
      targetUrl: safeUrl,
      placement,
      cost: chargedCost,
      durationDays,
      targetImpressions,
      impressions: 0,
      status: 'pending',
    })
  })

  return { ok: true, status: 'pending' as const, cost: chargedCost, durationDays, targetImpressions }
}

export async function reviewTextAd(adId: string, decision: 'approve' | 'reject') {
  await requireAdmin()
  await db.transaction(async (tx) => {
    const [ad] = await tx.select().from(textAds).where(eq(textAds.id, adId)).for('update')
    if (!ad) throw new Error('Iklan tidak ditemukan.')
    if (ad.status !== 'pending') throw new Error('Iklan sudah diproses sebelumnya.')

    if (decision === 'approve') {
      const now = new Date()
      const durationMs = Math.max(1, ad.durationDays || 1) * 24 * 60 * 60 * 1000
      const expiresAt = new Date(now.getTime() + durationMs)
      const [upd] = await tx
        .update(textAds)
        .set({ status: 'active', approvedAt: now, expiresAt })
        .where(and(eq(textAds.id, adId), eq(textAds.status, 'pending')))
        .returning({ id: textAds.id })
      if (!upd) throw new Error('Iklan sudah diproses sebelumnya.')
    } else {
      const [upd] = await tx
        .update(textAds)
        .set({ status: 'rejected' })
        .where(and(eq(textAds.id, adId), eq(textAds.status, 'pending')))
        .returning({ id: textAds.id })
      if (!upd) throw new Error('Iklan sudah diproses sebelumnya.')
      if (ad.cost > 0) {
        await tx.insert(wallets).values({ userId: ad.ownerId, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
        await tx
          .update(wallets)
          .set({ balance: sql`${wallets.balance} + ${ad.cost}`, updatedAt: new Date() })
          .where(eq(wallets.userId, ad.ownerId))

        await tx.insert(walletTransactions).values({
          id: makeId('adref'),
          userId: ad.ownerId,
          type: 'ad_refund',
          amount: ad.cost,
          status: 'completed',
          referenceId: ad.id,
          note: `Refund iklan ditolak: ${ad.title}`,
        })
      }
    }
  })
  return { ok: true }
}

export async function updateMyTextAd(input: {
  adId: string
  title: string
  body: string
  targetUrl?: string
  placement: 'personal' | 'group' | 'fanspage' | 'all'
}) {
  const user = await requireUser()
  const title = input.title.trim().slice(0, 80)
  const body = input.body.trim().slice(0, 220)
  if (!title || !body) throw new Error('Judul dan isi iklan wajib diisi.')

  let safeUrl = ''
  if (input.targetUrl?.trim()) {
    const raw = input.targetUrl.trim()
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      safeUrl = raw.slice(0, 300)
    } else {
      throw new Error('URL tautan harus diawali http:// atau https://')
    }
  }

  const placement = ['personal', 'group', 'fanspage', 'all'].includes(input.placement)
    ? input.placement
    : 'all'

  const [ad] = await db.select().from(textAds).where(eq(textAds.id, input.adId))
  if (!ad || ad.ownerId !== user.id) throw new Error('Iklan tidak ditemukan.')
  if (ad.status === 'rejected') throw new Error('Iklan yang ditolak tidak dapat diedit.')
  if (ad.status === 'completed') throw new Error('Iklan yang sudah selesai tidak dapat diedit.')
  if ((ad.editCount ?? 0) >= 3) {
    throw new Error('Batas edit iklan (3x) sudah tercapai.')
  }

  const [updated] = await db
    .update(textAds)
    .set({
      title,
      body,
      targetUrl: safeUrl,
      placement,
      editCount: sql`${textAds.editCount} + 1`,
    })
    .where(and(eq(textAds.id, ad.id), eq(textAds.ownerId, user.id), sql`${textAds.editCount} < 3`))
    .returning({ editCount: textAds.editCount })

  if (!updated) {
    throw new Error('Batas edit iklan (3x) sudah tercapai.')
  }

  return { ok: true, editCount: updated.editCount }
}

export async function toggleAdStatus(adId: string) {
  const user = await requireUser()
  const admins = getAdminEmails()
  const isAdmin = admins.includes(user.email.toLowerCase())

  const [ad] = await db.select().from(textAds).where(eq(textAds.id, adId))
  if (!ad || (!isAdmin && ad.ownerId !== user.id)) throw new Error('Iklan tidak ditemukan.')
  if (ad.status === 'pending') throw new Error('Iklan masih menunggu konfirmasi admin.')
  if (ad.status === 'rejected') throw new Error('Iklan yang ditolak tidak dapat diaktifkan.')
  if (ad.status === 'completed') throw new Error('Masa tayang atau target tayangan iklan sudah selesai.')

  const expired = resolveTextAdExpiresAt(ad).getTime() <= Date.now()
  const hitTarget = ad.targetImpressions > 0 && ad.impressions >= ad.targetImpressions
  if (expired || hitTarget) {
    await completeTextAdWithRefund(ad.id)
    throw new Error('Masa tayang atau target tayangan iklan sudah selesai.')
  }

  const nextStatus = ad.status === 'active' ? 'paused' : 'active'
  await db.update(textAds).set({ status: nextStatus }).where(eq(textAds.id, adId))
  return { status: nextStatus }
}

export async function deleteTextAd(adId: string) {
  const user = await requireUser()
  const admins = getAdminEmails()
  const isAdmin = admins.includes(user.email.toLowerCase())

  await db.transaction(async (tx) => {
    const [ad] = await tx.select().from(textAds).where(eq(textAds.id, adId)).for('update')
    if (!ad || (!isAdmin && ad.ownerId !== user.id)) return

    if (ad.status === 'pending' && ad.cost > 0) {
      await tx.insert(wallets).values({ userId: ad.ownerId, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
      await tx
        .update(wallets)
        .set({ balance: sql`${wallets.balance} + ${ad.cost}`, updatedAt: new Date() })
        .where(eq(wallets.userId, ad.ownerId))

      await tx.insert(walletTransactions).values({
        id: makeId('adref'),
        userId: ad.ownerId,
        type: 'ad_refund',
        amount: ad.cost,
        status: 'completed',
        referenceId: ad.id,
        note: `Refund pembatalan iklan: ${ad.title}`,
      })
    }

    await tx.delete(textAds).where(eq(textAds.id, adId))
  })
  return { ok: true }
}

/* ============================================================
   11. PROFIL PUBLIK & GIFT LANGSUNG DARI CHAT
   ============================================================ */

export type PublicProfileData = {
  id: string
  name: string
  username: string
  email: string
  phone: string
  image: string | null
  about: string
  joinedAt: Date
  postCount: number
  followerCount: number
  followingCount: number
  isFollowing: boolean
  pages: Array<{ id: string; name: string; slug: string }>
}

export async function getPublicProfile(targetUserId: string): Promise<PublicProfileData | null> {
  const viewer = await requireUser()
  const cleanId = typeof targetUserId === 'string' ? targetUserId.trim() : ''
  if (!cleanId) return null

  const [targetUser] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      image: users.image,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, cleanId))
    .limit(1)
  if (!targetUser) return null

  const [[settings], userPages, userPosts] = await Promise.all([
    db.select({
      username: userSettings.username,
      phone: userSettings.phone,
      about: userSettings.about,
    })
      .from(userSettings)
      .where(eq(userSettings.userId, targetUser.id))
      .limit(1),
    db.select({ id: communityPages.id, name: communityPages.name, slug: communityPages.slug })
      .from(communityPages)
      .where(eq(communityPages.ownerId, targetUser.id))
      .orderBy(desc(communityPages.createdAt))
      .limit(10),
    db.select({ id: posts.id })
      .from(posts)
      .where(eq(posts.authorId, targetUser.id))
      .limit(500),
  ])

  const publicEmail = targetUser.email.endsWith('@users.halochat.invalid')
    ? 'Nomor HP terverifikasi'
    : targetUser.email

  const followStats = await getUserFollowStats(targetUser.id, viewer.id)

  return {
    id: targetUser.id,
    name: targetUser.name,
    username: settings?.username ?? '',
    email: publicEmail,
    phone: settings?.phone ?? '',
    image: targetUser.image,
    about: (settings?.about || 'Halo! Saya menggunakan CuitCuit.').replace(/halochat/gi, 'CuitCuit'),
    joinedAt: targetUser.createdAt,
    postCount: userPosts.length,
    followerCount: followStats.followerCount,
    followingCount: followStats.followingCount,
    isFollowing: followStats.isFollowing,
    pages: userPages,
  }
}

export async function sendGiftByUserId(input: {
  recipientId: string
  amount: number
  giftLabel?: string
  note?: string
  targetLabel?: string
}): Promise<
  | { ok: true; recipientName: string; giftLabel: string; amount: number }
  | { ok: false; error: string }
> {
  try {
    const user = await requireUser()
    const minGiftCoins = Math.max(1, await getNumericSetting('min_gift_coins', 2))
    const amount = Math.floor(Number(input.amount))
    if (!Number.isFinite(amount) || amount < minGiftCoins) {
      return { ok: false, error: `Minimal kirim gift ${minGiftCoins.toLocaleString('id-ID')} Koin.` }
    }
    const recipientId = (input.recipientId ?? '').trim()
    if (!recipientId) return { ok: false, error: 'Penerima gift wajib dipilih.' }
    if (recipientId === user.id) return { ok: false, error: 'Tidak dapat mengirim gift ke diri sendiri.' }

    const [recipient] = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, recipientId))
      .limit(1)
    if (!recipient) return { ok: false, error: 'Pengguna penerima tidak ditemukan.' }

    const giftLabel = (input.giftLabel || 'Kopi').trim().slice(0, 30)
    const label = `Gift ${giftLabel}`

    const txErr = await db.transaction(async (tx) => {
      await tx.insert(wallets).values({ userId: user.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
      await tx.insert(wallets).values({ userId: recipient.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()

      const [debited] = await tx
        .update(wallets)
        .set({ coinBalance: sql`${wallets.coinBalance} - ${amount}`, updatedAt: new Date() })
        .where(and(eq(wallets.userId, user.id), gte(wallets.coinBalance, amount)))
        .returning({ coinBalance: wallets.coinBalance })
      if (!debited) {
        return 'Saldo koin tidak mencukupi. Silakan top up koin di menu Dompet terlebih dahulu.'
      }

      await tx
        .update(wallets)
        .set({ coinBalance: sql`${wallets.coinBalance} + ${amount}`, updatedAt: new Date() })
        .where(eq(wallets.userId, recipient.id))

      const suffix = input.note?.trim() ? ` — ${input.note.trim().slice(0, 120)}` : ''
      const targetDesc = input.targetLabel?.trim() ? ` (${input.targetLabel.trim().slice(0, 80)})` : ''
      await tx.insert(walletTransactions).values([
        {
          id: makeId('tx'),
          userId: user.id,
          type: 'gift_out',
          amount: -amount,
          status: 'completed',
          referenceId: recipient.id,
          destination: recipient.email,
          note: `${label} ke ${recipient.name}${targetDesc}${suffix}`,
        },
        {
          id: makeId('tx'),
          userId: recipient.id,
          type: 'gift_in',
          amount,
          status: 'completed',
          referenceId: user.id,
          destination: user.email,
          note: `${label} dari ${user.name}${targetDesc}${suffix}`,
        },
      ])
      return null
    })

    if (txErr) return { ok: false, error: txErr }
    return { ok: true, recipientName: recipient.name, giftLabel, amount }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message.includes('masuk terlebih dahulu')) {
      return { ok: false, error: message }
    }
    return { ok: false, error: 'Gagal mengirim gift. Silakan coba lagi.' }
  }
}
