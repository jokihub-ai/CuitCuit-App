'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { assertWithdrawPinIfRequired } from '@/lib/security-pin'

const DEFAULT_COIN_TO_IDR_RATE = 8 // Default jual 1 koin = Rp 8 (cegah arbitrase bonus)
const DEFAULT_IDR_TO_COIN_RATE = 10 // Default beli 1 koin = Rp 10
const DEFAULT_MIN_GIFT_COINS = 2 // Default minimal kirim gift 2 koin

export type ConversionBonusTier = {
  minIdr: number
  bonusPercent: number
}

const DEFAULT_BONUS_TIERS: ConversionBonusTier[] = [
  { minIdr: 25000, bonusPercent: 5 },
  { minIdr: 50000, bonusPercent: 10 },
  { minIdr: 100000, bonusPercent: 15 },
]

function sanitizeBonusTiers(raw: unknown): ConversionBonusTier[] {
  if (!Array.isArray(raw)) return []
  const cleaned: ConversionBonusTier[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as { minIdr?: unknown; bonusPercent?: unknown }
    const minIdr = Math.floor(Number(rec.minIdr))
    const bonusPercent = Math.min(100, Math.max(0, Math.round(Number(rec.bonusPercent) * 10) / 10))
    if (Number.isFinite(minIdr) && minIdr >= 100 && Number.isFinite(bonusPercent) && bonusPercent > 0) {
      cleaned.push({ minIdr, bonusPercent })
    }
  }
  return cleaned.sort((a, b) => a.minIdr - b.minIdr).slice(0, 12)
}

function calcBonusPercent(idrAmount: number, tiers: ConversionBonusTier[]): number {
  let matched = 0
  for (const t of tiers) {
    if (idrAmount >= t.minIdr && t.bonusPercent > matched) {
      matched = t.bonusPercent
    }
  }
  return matched
}

export async function getConversionConfig(): Promise<{
  idrToCoinRate: number
  coinToIdrRate: number
  bonusTiers: ConversionBonusTier[]
  minGiftCoins: number
}> {
  try {
    const res = await pool.query<{ key: string; value: string }>(
      `SELECT "key", "value" FROM "app_settings" WHERE "key" = ANY($1::text[])`,
      [['coin_to_idr_rate', 'idr_to_coin_rate', 'idr_to_coin_bonus_tiers', 'min_gift_coins']],
    )
    const map = new Map(res.rows.map((r) => [r.key, r.value]))
    const rawSell = Number.parseInt(map.get('coin_to_idr_rate') ?? '', 10)
    const coinToIdrRate = Number.isFinite(rawSell) && rawSell >= 1 ? rawSell : DEFAULT_COIN_TO_IDR_RATE
    const rawBuy = Number.parseInt(map.get('idr_to_coin_rate') ?? '', 10)
    const idrToCoinRate = Number.isFinite(rawBuy) && rawBuy >= 1 ? rawBuy : coinToIdrRate

    let bonusTiers = DEFAULT_BONUS_TIERS
    if (map.has('idr_to_coin_bonus_tiers')) {
      try {
        bonusTiers = sanitizeBonusTiers(JSON.parse(map.get('idr_to_coin_bonus_tiers') || '[]'))
      } catch {
        bonusTiers = []
      }
    }
    const rawMinGift = Number.parseInt(map.get('min_gift_coins') ?? '', 10)
    const minGiftCoins = Number.isFinite(rawMinGift) && rawMinGift >= 1 ? rawMinGift : DEFAULT_MIN_GIFT_COINS
    return { idrToCoinRate, coinToIdrRate, bonusTiers, minGiftCoins }
  } catch {
    return {
      idrToCoinRate: DEFAULT_IDR_TO_COIN_RATE,
      coinToIdrRate: DEFAULT_COIN_TO_IDR_RATE,
      bonusTiers: DEFAULT_BONUS_TIERS,
      minGiftCoins: DEFAULT_MIN_GIFT_COINS,
    }
  }
}

async function getCoinToIdrRate(): Promise<number> {
  const cfg = await getConversionConfig()
  return cfg.coinToIdrRate
}

export async function getMinGiftCoins(): Promise<number> {
  const cfg = await getConversionConfig()
  return cfg.minGiftCoins
}

export async function updateCoinToIdrRate(rate: number) {
  const cfg = await getConversionConfig()
  return updateConversionConfig({
    idrToCoinRate: cfg.idrToCoinRate,
    coinToIdrRate: rate,
    bonusTiers: cfg.bonusTiers,
  })
}

export async function updateConversionConfig(input: {
  idrToCoinRate: number
  coinToIdrRate: number
  bonusTiers: ConversionBonusTier[]
  minGiftCoins?: number
}) {
  await requireAdmin()
  await ensureFeatureTables()
  const cleanBuy = Math.floor(Number(input.idrToCoinRate))
  const cleanSell = Math.floor(Number(input.coinToIdrRate))
  if (!Number.isFinite(cleanBuy) || cleanBuy < 1 || cleanBuy > 1_000_000) {
    throw new Error('Kurs Rupiah → Koin harus antara Rp1 hingga Rp1.000.000 per 1 Koin.')
  }
  if (!Number.isFinite(cleanSell) || cleanSell < 1 || cleanSell > 1_000_000) {
    throw new Error('Kurs Koin → Rupiah harus antara Rp1 hingga Rp1.000.000 per 1 Koin.')
  }
  const cleanTiers = sanitizeBonusTiers(input.bonusTiers)
  const maxBonusPercent = cleanTiers.reduce((max, t) => Math.max(max, t.bonusPercent), 0)
  const effectiveReturnRatio = ((1 + maxBonusPercent / 100) * cleanSell) / cleanBuy
  if (effectiveReturnRatio >= 1) {
    throw new Error(
      `Konfigurasi kurs berisiko arbitrase: pengembalian efektif mencapai ${(effectiveReturnRatio * 100).toFixed(1)}%. Turunkan kurs jual koin atau persentase bonus.`,
    )
  }
  const rawMinGift = input.minGiftCoins !== undefined ? Math.floor(Number(input.minGiftCoins)) : NaN
  const cleanMinGift = Number.isFinite(rawMinGift) && rawMinGift >= 1 ? Math.min(1_000_000, rawMinGift) : DEFAULT_MIN_GIFT_COINS

  const entries: Array<[string, string]> = [
    ['idr_to_coin_rate', String(cleanBuy)],
    ['coin_to_idr_rate', String(cleanSell)],
    ['idr_to_coin_bonus_tiers', JSON.stringify(cleanTiers)],
  ]
  if (input.minGiftCoins !== undefined) {
    entries.push(['min_gift_coins', String(cleanMinGift)])
  }
  for (const [k, v] of entries) {
    await pool.query(
      `INSERT INTO "app_settings" ("key", "value", "updatedAt")
       VALUES ($1, $2, NOW())
       ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = NOW()`,
      [k, v],
    )
  }
  return { ok: true, idrToCoinRate: cleanBuy, coinToIdrRate: cleanSell, bonusTiers: cleanTiers, minGiftCoins: cleanMinGift }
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
  type: 'deposit_coin' | 'withdraw_coin' | 'gift_coin_out' | 'gift_coin_in' | 'convert_to_idr' | 'convert_to_coin' | 'daily_login_coin' | 'group_commission_coin' | 'page_commission_coin'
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
  approvedAt?: string | null
  expiresAt?: string | null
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
  idrToCoinRate: number
  coinToIdrRate: number
  minGiftCoins: number
  bonusTiers: ConversionBonusTier[]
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

  const [walletRes, pkgRes, txRes, convCfg] = await Promise.all([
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
    getConversionConfig(),
  ])

  return {
    coinBalance: Number(walletRes.rows[0]?.coinBalance ?? 0),
    idrToCoinRate: convCfg.idrToCoinRate,
    coinToIdrRate: convCfg.coinToIdrRate,
    minGiftCoins: convCfg.minGiftCoins,
    bonusTiers: convCfg.bonusTiers,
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

  const depToggleRes = await pool.query<{ value: string }>(
    `SELECT "value" FROM "app_settings" WHERE "key" = 'deposit_enabled' LIMIT 1`,
  )
  const rawEnabled = depToggleRes.rows[0]?.value?.trim().toLowerCase()
  if (rawEnabled === 'false' || rawEnabled === '0') {
    throw new Error('Fitur deposit sedang dinonaktifkan sementara oleh admin.')
  }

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
  const convCfg = await getConversionConfig()
  const coinRate = convCfg.coinToIdrRate
  const buyRate = convCfg.idrToCoinRate
  const client = await pool.connect()
  let newCoinBalance = 0
  let newBalance = 0
  let coinsDelta = 0
  let idrDelta = 0
  let bonusCoins = 0
  let bonusPercent = 0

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
      const baseCoins = Math.floor(rawAmount / buyRate)
      if (baseCoins < 1) {
        throw new Error(`Minimal konversi Rp${buyRate.toLocaleString('id-ID')} (1 Koin).`)
      }
      const idrUsed = baseCoins * buyRate
      if (currentIdr < idrUsed) {
        throw new Error(`Saldo Rupiah tidak mencukupi (tersedia Rp${currentIdr.toLocaleString('id-ID')}).`)
      }
      bonusPercent = calcBonusPercent(idrUsed, convCfg.bonusTiers)
      // Pengaman runtime: pastikan nilai jual balik koin total tidak melebihi Rupiah yang dipakai
      const potentialPayout = Math.floor((baseCoins * (100 + bonusPercent)) / 100) * coinRate
      if (potentialPayout >= idrUsed) {
        bonusPercent = 0
      }
      bonusCoins = Math.floor((baseCoins * bonusPercent) / 100)
      const totalCoins = baseCoins + bonusCoins
      coinsDelta = totalCoins
      idrDelta = -idrUsed
      const upd = await client.query(
        `UPDATE "wallets"
         SET "balance" = "balance" - $2,
             "coinBalance" = "coinBalance" + $3,
             "updatedAt" = NOW()
         WHERE "userId" = $1
         RETURNING "balance", "coinBalance"`,
        [user.id, idrUsed, totalCoins],
      )
      newBalance = Number(upd.rows[0]?.balance ?? 0)
      newCoinBalance = Number(upd.rows[0]?.coinBalance ?? 0)
      const bonusNote = bonusCoins > 0 ? ` (termasuk bonus ${bonusPercent}% = +${bonusCoins.toLocaleString('id-ID')} Koin)` : ''

      await client.query(
        `INSERT INTO "coin_transactions"
          ("id", "userId", "type", "packageId", "packageName", "coins", "amountIdr", "discountPercent", "method", "destination", "note", "status", "processedAt")
         VALUES ($1, $2, 'convert_to_coin', NULL, 'Konversi Rupiah → Koin', $3, $4, $5, 'Konversi Instan', 'Saldo Koin (Gift)', $6, 'completed', NOW())`,
        [makeId('conv'), user.id, totalCoins, idrUsed, bonusPercent, `1 Koin = Rp${buyRate}${bonusNote}`],
      )
      await client.query(
        `INSERT INTO "wallet_transactions"
          ("id", "userId", "type", "amount", "status", "method", "note")
         VALUES ($1, $2, 'convert_out', $3, 'completed', 'Konversi Koin', $4)`,
        [makeId('tx'), user.id, -idrUsed, `Konversi Rupiah ke ${totalCoins.toLocaleString('id-ID')} Koin${bonusNote}`],
      )
    }

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return { ok: true, balance: newBalance, coinBalance: newCoinBalance, coinsDelta, idrDelta, bonusCoins, bonusPercent, rate: input.direction === 'idr_to_coin' ? buyRate : coinRate }
}

export async function requestCoinWithdraw(input: {
  coins: number
  method: string
  destination: string
  note?: string
  pin?: string
}) {
  const user = await requireUser()
  await assertWithdrawPinIfRequired(user.id, input.pin)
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
  idrToCoinRate: number
  coinToIdrRate: number
  minGiftCoins: number
  bonusTiers: ConversionBonusTier[]
  packages: CoinPackage[]
  pendingTransactions: CoinTransaction[]
  recentTransactions: CoinTransaction[]
}> {
  await requireAdmin()
  await ensureFeatureTables()
  const convCfg = await getConversionConfig()
  const idrToCoinRate = convCfg.idrToCoinRate
  const coinToIdrRate = convCfg.coinToIdrRate
  const minGiftCoins = convCfg.minGiftCoins
  const bonusTiers = convCfg.bonusTiers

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
    idrToCoinRate,
    coinToIdrRate,
    minGiftCoins,
    bonusTiers,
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

async function expireOverdueVideoAds() {
  await ensureFeatureTables()
  await pool.query(
    `UPDATE "video_ads"
     SET "status" = 'completed'
     WHERE "status" IN ('active', 'paused')
       AND (
         ("expiresAt" IS NOT NULL AND "expiresAt" <= NOW())
         OR (
           "expiresAt" IS NULL
           AND COALESCE("approvedAt", "createdAt") + (GREATEST(1, "durationDays") * INTERVAL '1 day') <= NOW()
         )
       )`,
  )
}

export async function getAdminVideoAds(): Promise<VideoAdItem[]> {
  await requireAdmin()
  await expireOverdueVideoAds()

  const res = await pool.query(
    `SELECT va."id", va."ownerId", u."name" AS "ownerName", u."email" AS "ownerEmail",
            va."title", va."description", va."videoUrl", va."targetUrl", va."placement",
            va."durationDays", va."cost", va."status", va."impressions",
            va."approvedAt", va."expiresAt", va."createdAt"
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
    approvedAt: r.approvedAt ? new Date(r.approvedAt).toISOString() : null,
    expiresAt: r.expiresAt ? new Date(r.expiresAt).toISOString() : null,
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
  const rawVideoUrl = input.videoUrl.trim()
  if (!title || !rawVideoUrl) {
    throw new Error('Judul dan URL video wajib diisi.')
  }
  let safeVideoUrl = ''
  try {
    const parsedVideo = new URL(rawVideoUrl)
    if (parsedVideo.protocol !== 'https:' && parsedVideo.protocol !== 'http:') {
      throw new Error('URL video harus menggunakan http:// atau https://')
    }
    safeVideoUrl = parsedVideo.toString().slice(0, 500)
  } catch {
    throw new Error('URL video tidak valid. Gunakan http:// atau https://')
  }

  const rawTargetUrl = (input.targetUrl ?? '').trim()
  let safeTargetUrl = ''
  if (rawTargetUrl) {
    try {
      const parsedTarget = new URL(rawTargetUrl)
      if (parsedTarget.protocol !== 'https:' && parsedTarget.protocol !== 'http:') {
        throw new Error('Tautan tujuan harus menggunakan http:// atau https://')
      }
      safeTargetUrl = parsedTarget.toString().slice(0, 300)
    } catch {
      throw new Error('Tautan tujuan tidak valid. Gunakan http:// atau https://')
    }
  }

  const id = makeId('vad')
  const durationDays = Math.max(1, Math.floor(Number(input.durationDays) || 7))
  const now = new Date()
  const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000)
  await pool.query(
    `INSERT INTO "video_ads" ("id", "ownerId", "title", "description", "videoUrl", "targetUrl", "placement", "durationDays", "cost", "status", "approvedAt", "expiresAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active', $10, $11)`,
    [
      id,
      admin.id,
      title,
      (input.description ?? '').trim().slice(0, 300),
      safeVideoUrl,
      safeTargetUrl,
      (input.placement ?? 'all').slice(0, 40),
      durationDays,
      Math.max(0, Math.floor(Number(input.cost) || 0)),
      now,
      expiresAt,
    ],
  )
  return { ok: true, id }
}

export async function setAdminVideoAdStatus(
  id: string,
  status: 'active' | 'paused' | 'rejected' | 'completed',
) {
  await requireAdmin()
  await expireOverdueVideoAds()

  if (status === 'active') {
    const res = await pool.query<{
      status: string
      durationDays: number
      approvedAt: Date | null
      expiresAt: Date | null
    }>(
      `SELECT "status", "durationDays", "approvedAt", "expiresAt" FROM "video_ads" WHERE "id" = $1 LIMIT 1`,
      [id],
    )
    const row = res.rows[0]
    if (!row) throw new Error('Iklan video tidak ditemukan.')
    if (row.status === 'completed') {
      throw new Error('Masa tayang iklan video sudah berakhir dan tidak dapat diaktifkan kembali.')
    }
    const now = new Date()
    if (row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime()) {
      await pool.query(`UPDATE "video_ads" SET "status" = 'completed' WHERE "id" = $1`, [id])
      throw new Error('Masa tayang iklan video sudah berakhir dan tidak dapat diaktifkan kembali.')
    }
    if (!row.expiresAt) {
      const durationMs = Math.max(1, Number(row.durationDays) || 1) * 24 * 60 * 60 * 1000
      const expiresAt = new Date(now.getTime() + durationMs)
      await pool.query(
        `UPDATE "video_ads" SET "status" = 'active', "approvedAt" = COALESCE("approvedAt", $2), "expiresAt" = $3 WHERE "id" = $1`,
        [id, now, expiresAt],
      )
      return { ok: true }
    }
  }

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
    const minGiftCoins = await getMinGiftCoins()
    if (!Number.isFinite(coins) || coins < minGiftCoins) {
      return { ok: false, error: `Minimal kirim gift ${minGiftCoins.toLocaleString('id-ID')} koin.` }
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
