'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, eq, gte, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { wallets, walletTransactions } from '@/lib/db/schema'

const PROMO_DURATION_DAYS = [1, 3, 7, 14, 30] as const

const DURATION_LABELS: Record<number, string> = {
  1: '1 Hari',
  3: '3 Hari',
  7: '7 Hari (1 Minggu)',
  14: '14 Hari (2 Minggu)',
  30: '30 Hari (1 Bulan)',
}

const DEFAULT_DISCOUNTS: Record<string, number> = {
  '1': 0,
  '3': 10,
  '7': 20,
  '14': 30,
  '30': 40,
}

export type PromoPlan = {
  days: number
  label: string
  gross: number
  discountPct: number
  cost: number
}

export type PromoSettings = {
  enabled: boolean
  requireApproval: boolean
  dailyCost: number
  maxSlots: number
  discounts: Record<string, number>
  plans: PromoPlan[]
}

export type PromotedEntityItem = {
  id: string
  entityType: 'group' | 'page'
  entityId: string
  name: string
  slug: string | null
  avatarUrl: string
  tagline: string
  expiresAt: string
  count: number
}

export type AdminPromotionItem = {
  id: string
  entityType: 'group' | 'page'
  entityId: string
  ownerId: string
  title: string
  tagline: string
  durationDays: number
  cost: number
  status: 'pending' | 'active' | 'paused' | 'rejected' | 'expired'
  expiresAt: string
  createdAt: string
}

let promoTableReady: Promise<void> | null = null

async function ensurePromotionsTable() {
  if (!promoTableReady) {
    promoTableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "entity_promotions" (
          "id" text PRIMARY KEY NOT NULL,
          "entityType" text NOT NULL,
          "entityId" text NOT NULL,
          "ownerId" text NOT NULL,
          "title" text NOT NULL,
          "tagline" text DEFAULT '' NOT NULL,
          "durationDays" integer NOT NULL,
          "cost" integer NOT NULL,
          "status" text DEFAULT 'active' NOT NULL,
          "expiresAt" timestamp NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "entity_promotions_lookup_idx" ON "entity_promotions" ("entityType", "status", "expiresAt");

        CREATE TABLE IF NOT EXISTS "promo_settings" (
          "id" text PRIMARY KEY NOT NULL,
          "enabled" boolean DEFAULT true NOT NULL,
          "requireApproval" boolean DEFAULT false NOT NULL,
          "dailyCost" integer DEFAULT 2000 NOT NULL,
          "maxSlots" integer DEFAULT 4 NOT NULL,
          "discountsJson" text DEFAULT '{"1":0,"3":10,"7":20,"14":30,"30":40}' NOT NULL,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );
        INSERT INTO "promo_settings" ("id") VALUES ('default') ON CONFLICT ("id") DO NOTHING;
      `)
    })().catch((err) => {
      promoTableReady = null
      throw err
    })
  }
  await promoTableReady
}

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return session.user
}

async function requireAdmin() {
  const user = await requireUser()
  const admins = getAdminEmails()
  if (!admins.includes(user.email.toLowerCase())) {
    throw new Error('Akses khusus admin.')
  }
  return user
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

function parseDiscounts(raw?: string | null): Record<string, number> {
  const out: Record<string, number> = { ...DEFAULT_DISCOUNTS }
  if (!raw) return out
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    for (const d of PROMO_DURATION_DAYS) {
      const val = Number(parsed[String(d)])
      if (Number.isFinite(val)) {
        out[String(d)] = Math.min(100, Math.max(0, Math.floor(val)))
      }
    }
  } catch {
    // Keep defaults
  }
  return out
}

function buildPlans(dailyCost: number, discounts: Record<string, number>): PromoPlan[] {
  return PROMO_DURATION_DAYS.map((days) => {
    const gross = Math.max(0, dailyCost * days)
    const discountPct = Math.min(100, Math.max(0, Math.floor(Number(discounts[String(days)]) || 0)))
    const cost = Math.max(0, Math.round((gross * (100 - discountPct)) / 100))
    return {
      days,
      label: DURATION_LABELS[days] ?? `${days} Hari`,
      gross,
      discountPct,
      cost,
    }
  })
}

export async function getPromoSettings(): Promise<PromoSettings> {
  try {
    await ensurePromotionsTable()
    const res = await pool.query<{
      enabled: boolean
      requireApproval: boolean
      dailyCost: number
      maxSlots: number
      discountsJson: string
    }>(`SELECT "enabled", "requireApproval", "dailyCost", "maxSlots", "discountsJson" FROM "promo_settings" WHERE "id" = 'default' LIMIT 1`)
    const row = res.rows[0]
    const enabled = row?.enabled ?? true
    const requireApproval = row?.requireApproval ?? false
    const dailyCost = Math.max(0, Math.floor(Number(row?.dailyCost ?? 2000)))
    const maxSlots = Math.min(20, Math.max(1, Math.floor(Number(row?.maxSlots ?? 4))))
    const discounts = parseDiscounts(row?.discountsJson)
    return {
      enabled,
      requireApproval,
      dailyCost,
      maxSlots,
      discounts,
      plans: buildPlans(dailyCost, discounts),
    }
  } catch {
    return {
      enabled: true,
      requireApproval: false,
      dailyCost: 2000,
      maxSlots: 4,
      discounts: { ...DEFAULT_DISCOUNTS },
      plans: buildPlans(2000, DEFAULT_DISCOUNTS),
    }
  }
}

export async function getPromoPlans(): Promise<PromoPlan[]> {
  const settings = await getPromoSettings()
  return settings.plans
}

export async function updatePromoSettings(input: {
  enabled: boolean
  requireApproval: boolean
  dailyCost: number
  maxSlots: number
  discounts: Record<string, number>
}): Promise<{ ok: true; settings: PromoSettings } | { ok: false; error: string }> {
  try {
    await requireAdmin()
    await ensurePromotionsTable()
    const enabled = Boolean(input.enabled)
    const requireApproval = Boolean(input.requireApproval)
    const dailyCost = Math.max(0, Math.min(100_000_000, Math.floor(Number(input.dailyCost) || 0)))
    const maxSlots = Math.min(20, Math.max(1, Math.floor(Number(input.maxSlots) || 4)))
    const cleanDiscounts: Record<string, number> = {}
    for (const d of PROMO_DURATION_DAYS) {
      cleanDiscounts[String(d)] = Math.min(100, Math.max(0, Math.floor(Number(input.discounts?.[String(d)]) || 0)))
    }

    await pool.query(
      `UPDATE "promo_settings"
       SET "enabled" = $1,
           "requireApproval" = $2,
           "dailyCost" = $3,
           "maxSlots" = $4,
           "discountsJson" = $5,
           "updatedAt" = NOW()
       WHERE "id" = 'default'`,
      [enabled, requireApproval, dailyCost, maxSlots, JSON.stringify(cleanDiscounts)],
    )
    const settings = await getPromoSettings()
    return { ok: true, settings }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan iklan grup/halaman.' }
  }
}

async function expireOverduePromotions() {
  await ensurePromotionsTable()
  await pool.query(
    `UPDATE "entity_promotions"
     SET "status" = 'expired'
     WHERE "status" IN ('active', 'paused')
       AND "expiresAt" <= NOW()`,
  )
}

export async function getAdminPromotions(): Promise<AdminPromotionItem[]> {
  await requireAdmin()
  await expireOverduePromotions()
  const res = await pool.query<{
    id: string
    entityType: 'group' | 'page'
    entityId: string
    ownerId: string
    title: string
    tagline: string
    durationDays: number
    cost: number
    status: 'pending' | 'active' | 'paused' | 'rejected' | 'expired'
    expiresAt: Date | string
    createdAt: Date | string
  }>(
    `SELECT "id", "entityType", "entityId", "ownerId", "title", "tagline", "durationDays", "cost", "status", "expiresAt", "createdAt"
     FROM "entity_promotions"
     ORDER BY "createdAt" DESC
     LIMIT 60`,
  )
  return res.rows.map((r) => ({
    ...r,
    expiresAt: r.expiresAt instanceof Date ? r.expiresAt.toISOString() : String(r.expiresAt),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }))
}

export async function moderatePromotion(input: {
  promoId: string
  action: 'approve' | 'pause' | 'resume' | 'reject' | 'delete'
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin()
    await ensurePromotionsTable()

    const res = await pool.query<{
      id: string
      ownerId: string
      title: string
      entityType: string
      durationDays: number
      cost: number
      status: string
      expiresAt: Date | string
    }>(
      `SELECT "id", "ownerId", "title", "entityType", "durationDays", "cost", "status", "expiresAt"
       FROM "entity_promotions" WHERE "id" = $1 LIMIT 1`,
      [input.promoId],
    )
    const row = res.rows[0]
    if (!row) return { ok: false, error: 'Iklan tidak ditemukan.' }

    if (input.action === 'delete') {
      await pool.query(`DELETE FROM "entity_promotions" WHERE "id" = $1`, [row.id])
      return { ok: true }
    }

    if (input.action === 'approve') {
      const expiresAt = new Date(Date.now() + Math.max(1, row.durationDays) * 24 * 60 * 60 * 1000)
      await pool.query(
        `UPDATE "entity_promotions" SET "status" = 'active', "expiresAt" = $2 WHERE "id" = $1`,
        [row.id, expiresAt],
      )
      return { ok: true }
    }

    if (input.action === 'pause') {
      await pool.query(`UPDATE "entity_promotions" SET "status" = 'paused' WHERE "id" = $1`, [row.id])
      return { ok: true }
    }

    if (input.action === 'resume') {
      if (row.status === 'expired' || new Date(row.expiresAt).getTime() <= Date.now()) {
        await pool.query(`UPDATE "entity_promotions" SET "status" = 'expired' WHERE "id" = $1`, [row.id])
        return { ok: false, error: 'Masa tayang promosi sudah berakhir dan tidak dapat dilanjutkan.' }
      }
      await pool.query(`UPDATE "entity_promotions" SET "status" = 'active' WHERE "id" = $1`, [row.id])
      return { ok: true }
    }

    if (input.action === 'reject') {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const locked = await client.query<{
          id: string
          ownerId: string
          title: string
          entityType: string
          cost: number
          status: string
        }>(
          `SELECT "id", "ownerId", "title", "entityType", "cost", "status"
           FROM "entity_promotions"
           WHERE "id" = $1
           FOR UPDATE`,
          [row.id],
        )
        const current = locked.rows[0]
        if (!current) {
          await client.query('ROLLBACK')
          return { ok: false, error: 'Iklan tidak ditemukan.' }
        }
        if (current.status === 'rejected') {
          await client.query('ROLLBACK')
          return { ok: true }
        }
        await client.query(
          `UPDATE "entity_promotions" SET "status" = 'rejected' WHERE "id" = $1`,
          [current.id],
        )
        if (current.cost > 0) {
          await client.query(
            `INSERT INTO "wallets" ("userId", "balance", "lastLoginClaimDate")
             VALUES ($1, 0, '')
             ON CONFLICT ("userId") DO NOTHING`,
            [current.ownerId],
          )
          await client.query(
            `UPDATE "wallets" SET "balance" = "balance" + $2, "updatedAt" = NOW() WHERE "userId" = $1`,
            [current.ownerId, current.cost],
          )
          await client.query(
            `INSERT INTO "wallet_transactions"
               ("id", "userId", "type", "amount", "status", "referenceId", "destination", "note")
             VALUES ($1, $2, 'ad_refund', $3, 'completed', $4, $5, $6)`,
            [
              makeId('tx'),
              current.ownerId,
              current.cost,
              current.id,
              current.title,
              `Pengembalian dana iklan ${current.entityType === 'page' ? 'Halaman' : 'Grup'} "${current.title}" (ditolak admin)`,
            ],
          )
        }
        await client.query('COMMIT')
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      } finally {
        client.release()
      }
      return { ok: true }
    }

    return { ok: false, error: 'Aksi tidak dikenal.' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Gagal memperbarui status iklan.' }
  }
}

export async function promoteEntity(input: {
  entityType: 'group' | 'page'
  entityId: string
  durationDays: number
  tagline?: string
}): Promise<
  | { ok: true; cost: number; expiresAt: string; newBalance: number; status: 'pending' | 'active' }
  | { ok: false; error: string }
> {
  try {
    const user = await requireUser()
    await ensurePromotionsTable()
    const settings = await getPromoSettings()

    if (!settings.enabled) {
      return { ok: false, error: 'Fitur iklan grup/halaman sedang dinonaktifkan sementara oleh admin.' }
    }

    const entityType = input.entityType === 'page' ? 'page' : 'group'
    const entityId = (input.entityId ?? '').trim()
    if (!entityId) return { ok: false, error: 'Target grup/halaman tidak valid.' }

    const plan = settings.plans.find((p) => p.days === Number(input.durationDays))
    if (!plan) return { ok: false, error: 'Pilih paket durasi iklan yang tersedia.' }

    let entityTitle = ''
    if (entityType === 'page') {
      const pageRes = await pool.query<{ name: string; ownerId: string }>(
        `SELECT "name", "ownerId" FROM "community_pages" WHERE "id" = $1 LIMIT 1`,
        [entityId],
      )
      const page = pageRes.rows[0]
      if (!page) return { ok: false, error: 'Halaman tidak ditemukan.' }
      let authorized = page.ownerId === user.id
      if (!authorized) {
        try {
          const modRes = await pool.query<{ userId: string }>(
            `SELECT "userId" FROM "page_moderators" WHERE "pageId" = $1 AND "userId" = $2 LIMIT 1`,
            [entityId, user.id],
          )
          authorized = modRes.rows.length > 0
        } catch {
          authorized = false
        }
      }
      if (!authorized) return { ok: false, error: 'Hanya pemilik atau moderator halaman yang dapat mengiklankan.' }
      entityTitle = page.name
    } else {
      const grpRes = await pool.query<{ name: string }>(
        `SELECT "name" FROM "groups" WHERE "id" = $1 LIMIT 1`,
        [entityId],
      )
      const grp = grpRes.rows[0]
      if (!grp) return { ok: false, error: 'Grup tidak ditemukan.' }
      const memRes = await pool.query<{ role: string }>(
        `SELECT "role" FROM "group_members" WHERE "groupId" = $1 AND "userId" = $2 LIMIT 1`,
        [entityId, user.id],
      )
      const role = memRes.rows[0]?.role ?? ''
      if (role !== 'owner' && role !== 'admin' && role !== 'moderator') {
        return { ok: false, error: 'Hanya admin atau moderator grup yang dapat mengiklankan.' }
      }
      entityTitle = grp.name
    }

    const tagline = (input.tagline ?? '').trim().slice(0, 120)

    const result = await db.transaction(async (tx) => {
      await tx.insert(wallets).values({ userId: user.id, balance: 0, lastLoginClaimDate: '' }).onConflictDoNothing()
      const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, user.id))
      const balance = wallet?.balance ?? 0
      if (balance < plan.cost) {
        const need = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(plan.cost)
        const have = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(balance)
        return {
          ok: false as const,
          error: `Saldo tidak mencukupi (butuh ${need}, saldo Anda ${have}). Silakan deposit Rupiah di menu Dompet.`,
        }
      }

      if (plan.cost > 0) {
        const [updated] = await tx
          .update(wallets)
          .set({ balance: sql`${wallets.balance} - ${plan.cost}`, updatedAt: new Date() })
          .where(and(eq(wallets.userId, user.id), gte(wallets.balance, plan.cost)))
          .returning({ balance: wallets.balance })

        if (!updated) {
          const need = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(plan.cost)
          return {
            ok: false as const,
            error: `Saldo tidak mencukupi (butuh ${need}). Silakan deposit Rupiah di menu Dompet.`,
          }
        }

        const labelType = entityType === 'page' ? 'Halaman' : 'Grup'
        await tx.insert(walletTransactions).values({
          id: makeId('tx'),
          userId: user.id,
          type: 'ad_spend',
          amount: -plan.cost,
          status: 'completed',
          referenceId: entityId,
          destination: entityTitle,
          note: `Iklan ${labelType} "${entityTitle}" (${plan.label})`,
        })
        return { ok: true as const, newBalance: updated.balance }
      }

      return { ok: true as const, newBalance: balance }
    })

    if (!result.ok) return result

    const nextStatus: 'pending' | 'active' = settings.requireApproval ? 'pending' : 'active'

    const existingPromo = await pool.query<{ id: string; expiresAt: Date | string }>(
      `SELECT "id", "expiresAt" FROM "entity_promotions"
       WHERE "entityType" = $1 AND "entityId" = $2 AND "status" = 'active' AND "expiresAt" > NOW()
       ORDER BY "expiresAt" DESC LIMIT 1`,
      [entityType, entityId],
    )

    const baseTime = existingPromo.rows[0]?.expiresAt && nextStatus === 'active'
      ? new Date(existingPromo.rows[0].expiresAt).getTime()
      : Date.now()
    const expiresAt = new Date(baseTime + plan.days * 24 * 60 * 60 * 1000)

    if (existingPromo.rows[0] && nextStatus === 'active') {
      await pool.query(
        `UPDATE "entity_promotions"
         SET "expiresAt" = $2,
             "durationDays" = "durationDays" + $3,
             "cost" = "cost" + $4,
             "tagline" = CASE WHEN $5 <> '' THEN $5 ELSE "tagline" END
         WHERE "id" = $1`,
        [existingPromo.rows[0].id, expiresAt, plan.days, plan.cost, tagline],
      )
    } else {
      await pool.query(
        `INSERT INTO "entity_promotions"
         ("id", "entityType", "entityId", "ownerId", "title", "tagline", "durationDays", "cost", "status", "expiresAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [makeId('promo'), entityType, entityId, user.id, entityTitle, tagline, plan.days, plan.cost, nextStatus, expiresAt],
      )
    }

    return {
      ok: true,
      cost: plan.cost,
      expiresAt: expiresAt.toISOString(),
      newBalance: result.newBalance,
      status: nextStatus,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg.includes('masuk terlebih dahulu')) return { ok: false, error: msg }
    return { ok: false, error: 'Gagal memproses iklan. Silakan coba lagi.' }
  }
}

export async function getActivePromotions(entityType: 'group' | 'page'): Promise<PromotedEntityItem[]> {
  try {
    await ensurePromotionsTable()
    const settings = await getPromoSettings()
    if (!settings.enabled) return []
    const limit = Math.min(20, Math.max(1, settings.maxSlots))

    if (entityType === 'page') {
      const res = await pool.query<{
        id: string
        entityId: string
        name: string
        slug: string
        avatarUrl: string | null
        tagline: string
        expiresAt: Date | string
        cnt: string
      }>(
        `SELECT p."id", p."entityId", c."name", c."slug", c."avatarUrl", p."tagline", p."expiresAt",
                (SELECT COUNT(*) FROM "page_follows" f WHERE f."pageId" = c."id")::text AS cnt
         FROM "entity_promotions" p
         INNER JOIN "community_pages" c ON c."id" = p."entityId"
         WHERE p."entityType" = 'page' AND p."status" = 'active' AND p."expiresAt" > NOW()
         ORDER BY RANDOM()
         LIMIT $1`,
        [limit],
      )
      return res.rows.map((r) => ({
        id: r.id,
        entityType: 'page',
        entityId: r.entityId,
        name: r.name,
        slug: r.slug,
        avatarUrl: r.avatarUrl ?? '',
        tagline: r.tagline ?? '',
        expiresAt: r.expiresAt instanceof Date ? r.expiresAt.toISOString() : String(r.expiresAt),
        count: Number(r.cnt) || 0,
      }))
    }

    const res = await pool.query<{
      id: string
      entityId: string
      name: string
      avatarUrl: string | null
      tagline: string
      expiresAt: Date | string
      cnt: string
    }>(
      `SELECT p."id", p."entityId", g."name", g."avatarUrl", p."tagline", p."expiresAt",
              (SELECT COUNT(*) FROM "group_members" m WHERE m."groupId" = g."id")::text AS cnt
       FROM "entity_promotions" p
       INNER JOIN "groups" g ON g."id" = p."entityId"
       WHERE p."entityType" = 'group' AND p."status" = 'active' AND p."expiresAt" > NOW()
       ORDER BY RANDOM()
       LIMIT $1`,
      [limit],
    )
    return res.rows.map((r) => ({
      id: r.id,
      entityType: 'group',
      entityId: r.entityId,
      name: r.name,
      slug: null,
      avatarUrl: r.avatarUrl ?? '',
      tagline: r.tagline ?? '',
      expiresAt: r.expiresAt instanceof Date ? r.expiresAt.toISOString() : String(r.expiresAt),
      count: Number(r.cnt) || 0,
    }))
  } catch {
    return []
  }
}

export async function getActivePromotedEntityIds(entityType: 'group' | 'page'): Promise<Set<string>> {
  try {
    await ensurePromotionsTable()
    const res = await pool.query<{ entityId: string }>(
      `SELECT DISTINCT "entityId" FROM "entity_promotions"
       WHERE "entityType" = $1 AND "status" = 'active' AND "expiresAt" > NOW()`,
      [entityType],
    )
    return new Set(res.rows.map((r) => r.entityId))
  } catch {
    return new Set()
  }
}
