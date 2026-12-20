'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { eq, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { wallets, walletTransactions } from '@/lib/db/schema'

export type PromoPlan = {
  days: number
  label: string
  cost: number
}

const PROMO_PLANS: PromoPlan[] = [
  { days: 1, label: '1 Hari', cost: 2000 },
  { days: 3, label: '3 Hari', cost: 5000 },
  { days: 7, label: '7 Hari (1 Minggu)', cost: 10000 },
  { days: 14, label: '14 Hari (2 Minggu)', cost: 18000 },
  { days: 30, label: '30 Hari (1 Bulan)', cost: 35000 },
]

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
      `)
    })().catch((err) => {
      promoTableReady = null
      throw err
    })
  }
  await promoTableReady
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return session.user
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

export async function getPromoPlans(): Promise<PromoPlan[]> {
  return PROMO_PLANS
}

export async function promoteEntity(input: {
  entityType: 'group' | 'page'
  entityId: string
  durationDays: number
  tagline?: string
}): Promise<
  | { ok: true; cost: number; expiresAt: string; newBalance: number }
  | { ok: false; error: string }
> {
  try {
    const user = await requireUser()
    await ensurePromotionsTable()

    const entityType = input.entityType === 'page' ? 'page' : 'group'
    const entityId = (input.entityId ?? '').trim()
    if (!entityId) return { ok: false, error: 'Target grup/halaman tidak valid.' }

    const plan = PROMO_PLANS.find((p) => p.days === Number(input.durationDays))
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
        return {
          ok: false as const,
          error: `Saldo tidak mencukupi (butuh Rp${plan.cost.toLocaleString('id-ID')}, saldo Anda Rp${balance.toLocaleString('id-ID')}). Silakan deposit di menu Dompet.`,
        }
      }

      const [updated] = await tx
        .update(wallets)
        .set({ balance: sql`${wallets.balance} - ${plan.cost}`, updatedAt: new Date() })
        .where(eq(wallets.userId, user.id))
        .returning({ balance: wallets.balance })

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

      return { ok: true as const, newBalance: updated?.balance ?? Math.max(0, balance - plan.cost) }
    })

    if (!result.ok) return result

    const existingPromo = await pool.query<{ id: string; expiresAt: Date | string }>(
      `SELECT "id", "expiresAt" FROM "entity_promotions"
       WHERE "entityType" = $1 AND "entityId" = $2 AND "status" = 'active' AND "expiresAt" > NOW()
       ORDER BY "expiresAt" DESC LIMIT 1`,
      [entityType, entityId],
    )

    const baseTime = existingPromo.rows[0]?.expiresAt
      ? new Date(existingPromo.rows[0].expiresAt).getTime()
      : Date.now()
    const expiresAt = new Date(baseTime + plan.days * 24 * 60 * 60 * 1000)

    if (existingPromo.rows[0]) {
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
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)`,
        [makeId('promo'), entityType, entityId, user.id, entityTitle, tagline, plan.days, plan.cost, expiresAt],
      )
    }

    return {
      ok: true,
      cost: plan.cost,
      expiresAt: expiresAt.toISOString(),
      newBalance: result.newBalance,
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
         LIMIT 4`,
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
       LIMIT 4`,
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
