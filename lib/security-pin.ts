import 'server-only'
import crypto from 'node:crypto'
import { pool } from '@/lib/db'

const MAX_PIN_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000 // 15 menit

let tableReady: Promise<void> | null = null

export async function ensureSecurityTables(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "user_security_pins" (
          "userId" text PRIMARY KEY NOT NULL,
          "pinHash" text NOT NULL,
          "requireOnLogin" boolean DEFAULT true NOT NULL,
          "requireOnWithdraw" boolean DEFAULT true NOT NULL,
          "failedAttempts" integer DEFAULT 0 NOT NULL,
          "lockedUntil" timestamp,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );
      `)
      await pool.query(`
        ALTER TABLE "user_security_pins"
          ADD COLUMN IF NOT EXISTS "failedAttempts" integer DEFAULT 0 NOT NULL,
          ADD COLUMN IF NOT EXISTS "lockedUntil" timestamp;
      `)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "user_security_biometrics" (
          "userId" text PRIMARY KEY NOT NULL,
          "credentialId" text NOT NULL,
          "deviceLabel" text DEFAULT 'Perangkat' NOT NULL,
          "requireOnLogin" boolean DEFAULT true NOT NULL,
          "requireOnWithdraw" boolean DEFAULT true NOT NULL,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );
      `)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "user_password_meta" (
          "userId" text PRIMARY KEY NOT NULL,
          "lastChangedAt" timestamp DEFAULT now() NOT NULL
        );
      `)
    })().catch((err) => {
      tableReady = null
      throw err
    })
  }
  await tableReady
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':')
  if (parts.length !== 2) return false
  const [salt, keyHex] = parts
  if (!salt || !keyHex) return false
  const keyBuf = Buffer.from(keyHex, 'hex')
  const derived = crypto.scryptSync(pin, salt, 64)
  if (keyBuf.length !== derived.length) return false
  return crypto.timingSafeEqual(keyBuf, derived)
}

export function isValidPin(pin: string): boolean {
  return /^\d{6}$/.test(pin)
}

export async function verifyAndTrackPinAttempt(
  userId: string,
  pin: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureSecurityTables()
  const res = await pool.query<{
    pinHash: string
    failedAttempts: number
    lockedUntil: Date | null
  }>(
    `SELECT "pinHash", "failedAttempts", "lockedUntil"
     FROM "user_security_pins"
     WHERE "userId" = $1
     LIMIT 1`,
    [userId],
  )
  const row = res.rows[0]
  if (!row) return { ok: true }

  if (row.lockedUntil && new Date(row.lockedUntil).getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((new Date(row.lockedUntil).getTime() - Date.now()) / 60000))
    return { ok: false, error: `PIN terkunci sementara. Coba lagi dalam ${mins} menit.` }
  }

  const cleaned = String(pin ?? '').trim()
  if (!isValidPin(cleaned) || !verifyPinHash(cleaned, row.pinHash)) {
    const nextAttempts = (row.failedAttempts ?? 0) + 1
    const lockUntil = nextAttempts >= MAX_PIN_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS) : null
    await pool.query(
      `UPDATE "user_security_pins"
       SET "failedAttempts" = $2, "lockedUntil" = $3, "updatedAt" = now()
       WHERE "userId" = $1`,
      [userId, nextAttempts >= MAX_PIN_ATTEMPTS ? 0 : nextAttempts, lockUntil],
    )
    return {
      ok: false,
      error: lockUntil
        ? 'Terlalu banyak percobaan salah. PIN dikunci selama 15 menit.'
        : `PIN keamanan salah (${MAX_PIN_ATTEMPTS - nextAttempts} percobaan tersisa).`,
    }
  }

  await pool.query(
    `UPDATE "user_security_pins"
     SET "failedAttempts" = 0, "lockedUntil" = NULL
     WHERE "userId" = $1`,
    [userId],
  )
  return { ok: true }
}

export async function assertWithdrawPinIfRequired(userId: string, pin?: string): Promise<void> {
  await ensureSecurityTables()

  const pinRes = await pool.query<{ requireOnWithdraw: boolean }>(
    `SELECT "requireOnWithdraw" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [userId],
  )
  const pinRow = pinRes.rows[0]

  // Jangan lewati pengecekan PIN hanya karena ada row di user_security_biometrics
  if (!pinRow || !pinRow.requireOnWithdraw) return

  const check = await verifyAndTrackPinAttempt(userId, pin ?? '')
  if (!check.ok) {
    throw new Error(check.error)
  }
}
