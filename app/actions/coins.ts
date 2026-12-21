'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'

const DEFAULT_COIN_TO_IDR_RATE = 10 // Default 1 koin = Rp 10

async function getCoinToIdrRate(): Promise<number> {
  try {
    const res = await pool.query<{ value: string }>(
      `SELECT "value" FROM "app_settings" WHERE "key" = 'coin_to_idr_rate' LIMIT 1`,
    )
    const parsed = Number.parseInt(res.rows[0]?.value ?? '', 10)
    if (Number.isFinite(parsed) && parsed >= 1) return parsed
  } catch {
    // Fallback to default rate
  }
  return DEFAULT_COIN_TO_IDR_RATE
}

export async function updateCoinToIdrRate(rate: number) {
  await requireAdmin()
  await ensureFeatureTables()
  const cleanRate = Math.floor(Number(rate))
  if (!Number.isFinite(cleanRate) || cleanRate < 1 || cleanRate > 1_000_000) {
    throw new Error('Kurs konversi harus antara Rp1 hingga Rp1.000.000 per 1 Koin.')
  }
  await pool.query(
    `INSERT INTO "app_settings" ("key", "value", "updatedAt")
     VALUES ('coin_to_idr_rate', $1, NOW())
     ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = NOW()`,
    [String(cleanRate)],
  )
  return { ok: true, coinToIdrRate: cleanRate }
}

export type CoinPackage = {
  id: string
  name: string
  coins: number
  priceIdr: number
  discountPercent: number
  finalPriceIdr: number
  isActive: boolean
  sortOrder: number
}

export type CoinTransaction = {
  id: string
  userId: string
  userName?: string
  userEmail?: string
  type: 'deposit_coin' | 'withdraw_coin' | 'gift_coin_out' | 'gift_coin_in' | 'convert_to_idr' | 'convert_to_coin'
  packageId: string | null
  packageName: string
  coins: number
  amountIdr: number
  discountPercent: number
  method: string
  destination: string
  note: string
  status: 'pending' | 'completed' | 'rejected'
  createdAt: string
}

export type VideoAdItem = {
  id: string
  ownerId: string
  ownerName?: string
  ownerEmail?: string
  title: string
  description: string
  videoUrl: string
  targetUrl: string
  placement: string
  durationDays: number
  cost: number
  status: 'pending' | 'active' | 'paused' | 'rejected' | 'completed'
  impressions: number
  createdAt: string
}

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user
}

async function requireAdmin() {
  const user = await requireUser()
  const admins = getAdminEmails()
  if (!admins.includes(user.email.toLowerCase())) {
    throw new Error('Akses khusus admin')
  }
  return user
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

function calcFinalPrice(priceIdr: number, discountPercent: number): number {
  const cleanPrice = Math.max(0, Math.floor(priceIdr))
  const cleanDisc = Math.min(95, Math.max(0, Math.floor(discountPercent)))
  return Math.max(0, Math.round((cleanPrice * (100 - cleanDisc)) / 100))
}

function mapPackage(row: {
  id: string
  name: string
  coins: number
  priceIdr: number
  discountPercent: number
  isActive: boolean
  sortOrder: number
}): CoinPackage {
  return {
    id: row.id,
    name: row.name,
    coins: Number(row.coins) || 0,
    priceIdr: Number(row.priceIdr) || 0,
    discountPercent: Number(row.discountPercent) || 0,
    finalPriceIdr: calcFinalPrice(Number(row.priceIdr) || 0, Number(row.discountPercent) || 0),
    isActive: Boolean(row.isActive),
    sortOrder: Number(row.sortOrder) || 0,
  }
}

export async function getActiveCoinPackages(): Promise<CoinPackage[]> {
  await ensureFeatureTables()
  const res = await pool.query(
    `SELECT "id", "name", "coins", "priceIdr", "discountPercent", "isActive", "sortOrder"
     FROM "coin_packages"
     WHERE "isActive" = true
     ORDER BY "sortOrder" ASC, "coins" ASC`,
  )
  return res.rows.map(mapPackage)
}

export async function getMyCoinOverview(): Promise<{
  coinBalance: number
  coinToIdrRate: number
  packages: CoinPackage[]
  transactions: CoinTransaction[]
}> {
  const user = await requireUser()
  await ensureFeatureTables()
  await pool.query(
    `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
     VALUES ($1, 0, 0, '')
     ON CONFLICT ("userId") DO NOTHING`,
    [user.id],
  )

  const [walletRes, pkgRes, txRes, rate] = await Promise.all([
    pool.query(`SELECT "coinBalance" FROM "wallets" WHERE "userId" = $1`, [user.id]),
    pool.query(
      `SELECT "id", "name", "coins", "priceIdr", "discountPercent", "isActive", "sortOrder"
       FROM "coin_packages"
       WHERE "isActive" = true
       ORDER BY "sortOrder" ASC, "coins" ASC`,
    ),
    pool.query(
      `SELECT "id", "userId", "type", "packageId", "packageName", "coins", "amountIdr",
              "discountPercent", "method", "destination", "note", "status", "createdAt"
       FROM "coin_transactions"
       WHERE "userId" = $1
       ORDER BY "createdAt" DESC
       LIMIT 50`,
      [user.id],
    ),
    getCoinToIdrRate(),
  ])

  return {
    coinBalance: Number(walletRes.rows[0]?.coinBalance ?? 0),
    coinToIdrRate: rate,
    packages: pkgRes.rows.map(mapPackage),
    transactions: txRes.rows.map((r) => ({
      ...r,
      coins: Number(r.coins),
      amountIdr: Number(r.amountIdr),
      discountPercent: Number(r.discountPercent),
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  }
}

export async function requestCoinDeposit(input: {
  packageId: string
  method: string
  note?: string
}) {
  const user = await requireUser()
  await ensureFeatureTables()

  const pkgRes = await pool.query(
    `SELECT "id", "name", "coins", "priceIdr", "discountPercent", "isActive", "sortOrder"
     FROM "coin_packages"
     WHERE "id" = $1 AND "isActive" = true
     LIMIT 1`,
    [input.packageId],
  )
  if (pkgRes.rows.length === 0) {
    throw new Error('Paket koin tidak ditemukan atau sedang nonaktif.')
  }
  const pkg = mapPackage(pkgRes.rows[0])

  await pool.query(
    `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
     VALUES ($1, 0, 0, '')
     ON CONFLICT ("userId") DO NOTHING`,
    [user.id],
  )

  await pool.query(
    `INSERT INTO "coin_transactions"
      ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status")
     VALUES ($1, $2, 'deposit_coin', $3, $4, $5, $6, $7, $8, '', $9, 'pending')`,
    [
      makeId('cdep'),
      user.id,
      pkg.id,
      pkg.name,
      pkg.coins,
      pkg.finalPriceIdr,
      pkg.discountPercent,
      input.method.trim().slice(0, 60) || 'Transfer Bank / QRIS',
      (input.note ?? '').trim().slice(0, 200),
    ],
  )

  return { ok: true, pkg }
}

export async function convertBalance(input: {
  direction: 'coin_to_idr' | 'idr_to_coin'
  amount: number
}) {
  const user = await requireUser()
  const rawAmount = Math.floor(Number(input.amount))
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    throw new Error('Nominal konversi harus lebih dari 0.')
  }

  await ensureFeatureTables()
  const coinRate = await getCoinToIdrRate()
  const client = await pool.connect()
  let newCoinBalance = 0
  let newBalance = 0
  let coinsDelta = 0
  let idrDelta = 0

  try {
    await client.query('BEGIN')
    await client.query(
      `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
       VALUES ($1, 0, 0, '')
       ON CONFLICT ("userId") DO NOTHING`,
      [user.id],
    )
    const wRes = await client.query(
      `SELECT "balance", "coinBalance" FROM "wallets" WHERE "userId" = $1 FOR UPDATE`,
      [user.id],
    )
    const currentIdr = Number(wRes.rows[0]?.balance ?? 0)
    const currentCoins = Number(wRes.rows[0]?.coinBalance ?? 0)

    if (input.direction === 'coin_to_idr') {
      const coinsToConvert = rawAmount
      if (coinsToConvert < 1) {
        throw new Error('Minimal konversi 1 Koin.')
      }
      if (currentCoins < coinsToConvert) {
        throw new Error(`Saldo koin tidak mencukupi (tersedia ${currentCoins.toLocaleString('id-ID')} Koin).`)
      }
      const idrOut = coinsToConvert * coinRate
      coinsDelta = -coinsToConvert
      idrDelta = idrOut
      const upd = await client.query(
        `UPDATE "wallets"
         SET "coinBalance" = "coinBalance" - $2,
             "balance" = "balance" + $3,
             "updatedAt" = NOW()
         WHERE "userId" = $1
         RETURNING "balance", "coinBalance"`,
        [user.id, coinsToConvert, idrOut],
      )
      newBalance = Number(upd.rows[0]?.balance ?? 0)
      newCoinBalance = Number(upd.rows[0]?.coinBalance ?? 0)

      await client.query(
        `INSERT INTO "coin_transactions"
          ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
         VALUES ($1, $2, 'convert_to_idr', NULL, 'Konversi Koin → Rupiah', $3, $4, 0, 'Konversi Instan', 'Saldo Rupiah', $5, 'completed', NOW())`,
        [makeId('conv'), user.id, -coinsToConvert, idrOut, `1 Koin = Rp${coinRate}`],
      )
      await client.query(
        `INSERT INTO "wallet_transactions"
          ("id", "userId", "type", "amount", "status", "method", "note")
         VALUES ($1, $2, 'convert_in', $3, 'completed', 'Konversi Koin', $4)`,
        [makeId('tx'), user.id, idrOut, `Konversi ${coinsToConvert.toLocaleString('id-ID')} Koin ke Rupiah`],
      )
    } else {
      const coinsOut = Math.floor(rawAmount / coinRate)
      if (coinsOut < 1) {
        throw new Error(`Minimal konversi Rp${coinRate.toLocaleString('id-ID')} (1 Koin).`)
      }
      const idrUsed = coinsOut * coinRate
      if (currentIdr < idrUsed) {
        throw new Error(`Saldo Rupiah tidak mencukupi (tersedia Rp${currentIdr.toLocaleString('id-ID')}).`)
      }
      coinsDelta = coinsOut
      idrDelta = -idrUsed
      const upd = await client.query(
        `UPDATE "wallets"
         SET "balance" = "balance" - $2,
             "coinBalance" = "coinBalance" + $3,
             "updatedAt" = NOW()
         WHERE "userId" = $1
         RETURNING "balance", "coinBalance"`,
        [user.id, idrUsed, coinsOut],
      )
      newBalance = Number(upd.rows[0]?.balance ?? 0)
      newCoinBalance = Number(upd.rows[0]?.coinBalance ?? 0)

      await client.query(
        `INSERT INTO "coin_transactions"
          ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
         VALUES ($1, $2, 'convert_to_coin', NULL, 'Konversi Rupiah → Koin', $3, $4, 0, 'Konversi Instan', 'Saldo Koin (Gift)', $5, 'completed', NOW())`,
        [makeId('conv'), user.id, coinsOut, idrUsed, `1 Koin = Rp${coinRate}`],
      )
      await client.query(
        `INSERT INTO "wallet_transactions"
          ("id", "userId", "type", "amount", "status", "method", "note")
         VALUES ($1, $2, 'convert_out', $3, 'completed', 'Konversi Koin', $4)`,
        [makeId('tx'), user.id, -idrUsed, `Konversi Rupiah ke ${coinsOut.toLocaleString('id-ID')} Koin`],
      )
    }

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return { ok: true, balance: newBalance, coinBalance: newCoinBalance, coinsDelta, idrDelta, rate: coinRate }
}

export async function requestCoinWithdraw(input: {
  coins: number
  method: string
  destination: string
  note?: string
}) {
  const user = await requireUser()
  const coins = Math.floor(Number(input.coins))
  if (!Number.isFinite(coins) || coins < 100) {
    throw new Error('Minimal penarikan 100 koin (Rp1.000).')
  }
  if (!input.destination.trim()) {
    throw new Error('Rekening / e-wallet tujuan wajib diisi.')
  }

  await ensureFeatureTables()
  const coinRate = await getCoinToIdrRate()
  const payoutIdr = coins * coinRate

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(
      `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
       VALUES ($1, 0, 0, '')
       ON CONFLICT ("userId") DO NOTHING`,
      [user.id],
    )
    const wRes = await client.query(
      `SELECT "coinBalance" FROM "wallets" WHERE "userId" = $1 FOR UPDATE`,
      [user.id],
    )
    const currentCoins = Number(wRes.rows[0]?.coinBalance ?? 0)
    if (currentCoins < coins) {
      throw new Error(`Saldo koin tidak mencukupi (tersedia ${currentCoins.toLocaleString('id-ID')} koin).`)
    }

    await client.query(
      `UPDATE "wallets" SET "coinBalance" = "coinBalance" - $2, "updatedAt" = NOW() WHERE "userId" = $1`,
      [user.id, coins],
    )

    await client.query(
      `INSERT INTO "coin_transactions"
        ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status")
       VALUES ($1, $2, 'withdraw_coin', NULL, 'Penarikan Koin', $3, $4, 0, $5, $6, $7, 'pending')`,
      [
        makeId('cwd'),
        user.id,
        -coins,
        payoutIdr,
        input.method.trim().slice(0, 60) || 'Bank/E-Wallet',
        input.destination.trim().slice(0, 120),
        (input.note ?? '').trim().slice(0, 200),
      ],
    )
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return { ok: true, coins, payoutIdr }
}

/* ============================================================
   ADMIN: PAKET KOIN, DEPOSIT & PENARIKAN KOIN
   ============================================================ */

export async function getAdminCoinData(): Promise<{
  coinToIdrRate: number
  packages: CoinPackage[]
  pendingTransactions: CoinTransaction[]
  recentTransactions: CoinTransaction[]
}> {
  await requireAdmin()
  await ensureFeatureTables()
  const coinToIdrRate = await getCoinToIdrRate()

  const [pkgRes, txRes] = await Promise.all([
    pool.query(
      `SELECT "id", "name", "coins", "priceIdr", "discountPercent", "isActive", "sortOrder"
       FROM "coin_packages"
       ORDER BY "sortOrder" ASC, "coins" ASC`,
    ),
    pool.query(
      `SELECT ct."id", ct."userId", u."name" AS "userName", u."email" AS "userEmail",
              ct."type", ct."packageId", ct."packageName", ct."coins", ct."amountIdr",
              ct."discountPercent", ct."method", ct."destination", ct."note", ct."status", ct."createdAt"
       FROM "coin_transactions" ct
       LEFT JOIN "user" u ON u."id" = ct."userId"
       ORDER BY CASE WHEN ct."status" = 'pending' THEN 0 ELSE 1 END, ct."createdAt" DESC
       LIMIT 100`,
    ),
  ])

  const allTx: CoinTransaction[] = txRes.rows.map((r) => ({
    ...r,
    userName: r.userName ?? 'Pengguna',
    userEmail: r.userEmail ?? '-',
    coins: Number(r.coins),
    amountIdr: Number(r.amountIdr),
    discountPercent: Number(r.discountPercent),
    createdAt: new Date(r.createdAt).toISOString(),
  }))

  return {
    coinToIdrRate,
    packages: pkgRes.rows.map(mapPackage),
    pendingTransactions: allTx.filter((t) => t.status === 'pending'),
    recentTransactions: allTx.filter((t) => t.status !== 'pending'),
  }
}

export async function saveCoinPackage(input: {
  id?: string
  name: string
  coins: number
  priceIdr: number
  discountPercent: number
  isActive: boolean
  sortOrder: number
}) {
  await requireAdmin()
  await ensureFeatureTables()

  const name = input.name.trim().slice(0, 60)
  const coins = Math.max(1, Math.floor(Number(input.coins) || 0))
  const priceIdr = Math.max(100, Math.floor(Number(input.priceIdr) || 0))
  const discountPercent = Math.min(95, Math.max(0, Math.floor(Number(input.discountPercent) || 0)))
  const sortOrder = Math.max(0, Math.floor(Number(input.sortOrder) || 0))
  const isActive = Boolean(input.isActive)

  if (!name) throw new Error('Nama paket wajib diisi.')

  const id = input.id?.trim() || makeId('coin_pkg')
  await pool.query(
    `INSERT INTO "coin_packages" ("id", "name", "coins", "priceIdr", "discountPercent", "isActive", "sortOrder", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT ("id") DO UPDATE SET
       "name" = EXCLUDED."name",
       "coins" = EXCLUDED."coins",
       "priceIdr" = EXCLUDED."priceIdr",
       "discountPercent" = EXCLUDED."discountPercent",
       "isActive" = EXCLUDED."isActive",
       "sortOrder" = EXCLUDED."sortOrder",
       "updatedAt" = NOW()`,
    [id, name, coins, priceIdr, discountPercent, isActive, sortOrder],
  )
  return { ok: true, id }
}

export async function toggleCoinPackageActive(id: string, isActive: boolean) {
  await requireAdmin()
  await ensureFeatureTables()
  await pool.query(
    `UPDATE "coin_packages" SET "isActive" = $2, "updatedAt" = NOW() WHERE "id" = $1`,
    [id, isActive],
  )
  return { ok: true }
}

export async function deleteCoinPackage(id: string) {
  await requireAdmin()
  await ensureFeatureTables()
  await pool.query(`DELETE FROM "coin_packages" WHERE "id" = $1`, [id])
  return { ok: true }
}

export async function reviewCoinTransaction(txId: string, decision: 'approve' | 'reject') {
  await requireAdmin()
  await ensureFeatureTables()

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const res = await client.query(
      `SELECT * FROM "coin_transactions" WHERE "id" = $1 FOR UPDATE`,
      [txId],
    )
    const row = res.rows[0]
    if (!row || row.status !== 'pending') {
      throw new Error('Transaksi koin sudah diproses.')
    }

    if (decision === 'approve') {
      if (row.type === 'deposit_coin') {
        await client.query(
          `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
           VALUES ($1, 0, 0, '')
           ON CONFLICT ("userId") DO NOTHING`,
          [row.userId],
        )
        await client.query(
          `UPDATE "wallets" SET "coinBalance" = "coinBalance" + $2, "updatedAt" = NOW() WHERE "userId" = $1`,
          [row.userId, Math.abs(Number(row.coins))],
        )
      }
      await client.query(
        `UPDATE "coin_transactions" SET "status" = 'completed', "processedAt" = NOW() WHERE "id" = $1`,
        [txId],
      )
    } else {
      if (row.type === 'withdraw_coin') {
        await client.query(
          `UPDATE "wallets" SET "coinBalance" = "coinBalance" + $2, "updatedAt" = NOW() WHERE "userId" = $1`,
          [row.userId, Math.abs(Number(row.coins))],
        )
      }
      await client.query(
        `UPDATE "coin_transactions" SET "status" = 'rejected', "processedAt" = NOW() WHERE "id" = $1`,
        [txId],
      )
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return { ok: true }
}

/* ============================================================
   ADMIN: IKLAN VIDEO (MENU TERPISAH)
   ============================================================ */

export async function getAdminVideoAds(): Promise<VideoAdItem[]> {
  await requireAdmin()
  await ensureFeatureTables()

  const res = await pool.query(
    `SELECT va."id", va."ownerId", u."name" AS "ownerName", u."email" AS "ownerEmail",
            va."title", va."description", va."videoUrl", va."targetUrl", va."placement",
            va."durationDays", va."cost", va."status", va."impressions", va."createdAt"
     FROM "video_ads" va
     LEFT JOIN "user" u ON u."id" = va."ownerId"
     ORDER BY CASE WHEN va."status" = 'pending' THEN 0 ELSE 1 END, va."createdAt" DESC
     LIMIT 100`,
  )
  return res.rows.map((r) => ({
    ...r,
    ownerName: r.ownerName ?? 'Admin',
    ownerEmail: r.ownerEmail ?? '-',
    durationDays: Number(r.durationDays) || 1,
    cost: Number(r.cost) || 0,
    impressions: Number(r.impressions) || 0,
    createdAt: new Date(r.createdAt).toISOString(),
  }))
}

export async function createAdminVideoAd(input: {
  title: string
  description?: string
  videoUrl: string
  targetUrl?: string
  placement?: string
  durationDays?: number
  cost?: number
}) {
  const admin = await requireAdmin()
  await ensureFeatureTables()

  const title = input.title.trim().slice(0, 120)
  const videoUrl = input.videoUrl.trim()
  if (!title || !videoUrl) {
    throw new Error('Judul dan URL video wajib diisi.')
  }

  const id = makeId('vad')
  await pool.query(
    `INSERT INTO "video_ads" ("id", "ownerId", "title", "description", "videoUrl", "targetUrl", "placement", "durationDays", "cost", "status")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')`,
    [
      id,
      admin.id,
      title,
      (input.description ?? '').trim().slice(0, 300),
      videoUrl.slice(0, 500),
      (input.targetUrl ?? '').trim().slice(0, 300),
      (input.placement ?? 'all').slice(0, 40),
      Math.max(1, Math.floor(Number(input.durationDays) || 7)),
      Math.max(0, Math.floor(Number(input.cost) || 0)),
    ],
  )
  return { ok: true, id }
}

export async function setAdminVideoAdStatus(
  id: string,
  status: 'active' | 'paused' | 'rejected' | 'completed',
) {
  await requireAdmin()
  await ensureFeatureTables()
  await pool.query(`UPDATE "video_ads" SET "status" = $2 WHERE "id" = $1`, [id, status])
  return { ok: true }
}

export async function deleteAdminVideoAd(id: string) {
  await requireAdmin()
  await ensureFeatureTables()
  await pool.query(`DELETE FROM "video_ads" WHERE "id" = $1`, [id])
  return { ok: true }
}

export async function sendCoinGiftByUserId(input: {
  recipientId: string
  coins: number
  giftLabel: string
  note?: string
}): Promise<
  | { ok: true; giftLabel: string; coins: number; recipientName: string; newCoinBalance: number }
  | { ok: false; error: string }
> {
  try {
    const user = await requireUser()
    await ensureFeatureTables()

    const recipientId = (input.recipientId ?? '').trim()
    const coins = Math.floor(Number(input.coins))
    const giftLabel = (input.giftLabel ?? 'Gift').trim().slice(0, 40) || 'Gift'
    const note = (input.note ?? '').trim().slice(0, 120)

    if (!recipientId || recipientId === user.id) {
      return { ok: false, error: 'Penerima gift tidak valid.' }
    }
    if (!Number.isFinite(coins) || coins < 10) {
      return { ok: false, error: 'Minimal kirim gift 10 koin.' }
    }

    const rRes = await pool.query(`SELECT "id", "name" FROM "user" WHERE "id" = $1 LIMIT 1`, [recipientId])
    const recipient = rRes.rows[0]
    if (!recipient) {
      return { ok: false, error: 'Pengguna penerima tidak ditemukan.' }
    }

    const client = await pool.connect()
    let newCoinBalance = 0
    try {
      await client.query('BEGIN')
      await client.query(
        `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
         VALUES ($1, 0, 0, '')
         ON CONFLICT ("userId") DO NOTHING`,
        [user.id],
      )
      await client.query(
        `INSERT INTO "wallets" ("userId", "balance", "coinBalance", "lastLoginClaimDate")
         VALUES ($1, 0, 0, '')
         ON CONFLICT ("userId") DO NOTHING`,
        [recipientId],
      )

      const sRes = await client.query(
        `SELECT "coinBalance" FROM "wallets" WHERE "userId" = $1 FOR UPDATE`,
        [user.id],
      )
      const currentCoins = Number(sRes.rows[0]?.coinBalance ?? 0)
      if (currentCoins < coins) {
        await client.query('ROLLBACK')
        return {
          ok: false,
          error: `Saldo koin tidak mencukupi (tersedia ${currentCoins.toLocaleString('id-ID')} koin). Silakan top up koin di menu Dompet.`,
        }
      }

      const upd = await client.query(
        `UPDATE "wallets" SET "coinBalance" = "coinBalance" - $2, "updatedAt" = NOW()
         WHERE "userId" = $1
         RETURNING "coinBalance"`,
        [user.id, coins],
      )
      newCoinBalance = Number(upd.rows[0]?.coinBalance ?? 0)

      await client.query(
        `UPDATE "wallets" SET "coinBalance" = "coinBalance" + $2, "updatedAt" = NOW()
         WHERE "userId" = $1`,
        [recipientId, coins],
      )

      const coinRate = await getCoinToIdrRate()
      const amountIdr = coins * coinRate
      await client.query(
        `INSERT INTO "coin_transactions"
          ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
         VALUES ($1, $2, 'gift_coin_out', NULL, $3, $4, $5, 0, 'Gift Koin', $6, $7, 'completed', NOW())`,
        [makeId('cgout'), user.id, `Gift ${giftLabel}`, -coins, amountIdr, recipient.name, note],
      )
      await client.query(
        `INSERT INTO "coin_transactions"
          ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
         VALUES ($1, $2, 'gift_coin_in', NULL, $3, $4, $5, 0, 'Gift Koin', $6, $7, 'completed', NOW())`,
        [makeId('cgin'), recipientId, `Gift ${giftLabel}`, coins, amountIdr, user.name, note],
      )

      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }

    return { ok: true, giftLabel, coins, recipientName: recipient.name, newCoinBalance }
  } catch (err) {
    console.error('sendCoinGiftByUserId failed:', err)
    return { ok: false, error: 'Gagal mengirim gift koin. Silakan coba lagi.' }
  }
}
