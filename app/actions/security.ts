'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

export type SecurityPinStatus = {
  userId: string
  hasPin: boolean
  requireOnLogin: boolean
  requireOnWithdraw: boolean
  googleLinked: boolean
  hasPasswordAccount: boolean
}

let tableReady: Promise<void> | null = null

export async function ensureSecurityPinTable() {
  if (!tableReady) {
    tableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "user_security_pins" (
          "userId" text PRIMARY KEY NOT NULL,
          "pinHash" text NOT NULL,
          "requireOnLogin" boolean DEFAULT true NOT NULL,
          "requireOnWithdraw" boolean DEFAULT true NOT NULL,
          "updatedAt" timestamp DEFAULT now() NOT NULL
        );
      `)
    })().catch((err) => {
      tableReady = null
      throw err
    })
  }
  await tableReady
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

function verifyPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':')
  if (parts.length !== 2) return false
  const [salt, keyHex] = parts
  if (!salt || !keyHex) return false
  const keyBuf = Buffer.from(keyHex, 'hex')
  const derived = crypto.scryptSync(pin, salt, 64)
  if (keyBuf.length !== derived.length) return false
  return crypto.timingSafeEqual(keyBuf, derived)
}

function isValidPin(pin: string): boolean {
  return /^\d{6}$/.test(pin)
}

async function getSessionUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  return session?.user ?? null
}

async function requireUser() {
  const user = await getSessionUser()
  if (!user) throw new Error('Silakan masuk terlebih dahulu.')
  return user
}

export async function getSecurityPinStatus(): Promise<SecurityPinStatus | null> {
  const user = await getSessionUser()
  if (!user) return null
  await ensureSecurityPinTable()

  const [pinRes, accRes] = await Promise.all([
    pool.query<{ requireOnLogin: boolean; requireOnWithdraw: boolean }>(
      `SELECT "requireOnLogin", "requireOnWithdraw" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
      [user.id],
    ),
    pool.query<{ providerId: string }>(
      `SELECT "providerId" FROM "account" WHERE "userId" = $1`,
      [user.id],
    ),
  ])

  const pinRow = pinRes.rows[0]
  const providers = new Set(accRes.rows.map((r) => String(r.providerId).toLowerCase()))

  return {
    userId: user.id,
    hasPin: Boolean(pinRow),
    requireOnLogin: pinRow ? Boolean(pinRow.requireOnLogin) : false,
    requireOnWithdraw: pinRow ? Boolean(pinRow.requireOnWithdraw) : false,
    googleLinked: providers.has('google'),
    hasPasswordAccount: providers.has('credential') || providers.has('email-password'),
  }
}

export async function setOrUpdateSecurityPin(input: {
  currentPin?: string
  newPin: string
  requireOnLogin?: boolean
  requireOnWithdraw?: boolean
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const newPin = String(input.newPin ?? '').trim()
  if (!isValidPin(newPin)) {
    return { ok: false, error: 'PIN baru harus terdiri dari 6 digit angka.' }
  }

  const existing = await pool.query<{ pinHash: string }>(
    `SELECT "pinHash" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  const existingRow = existing.rows[0]
  if (existingRow) {
    const currentPin = String(input.currentPin ?? '').trim()
    if (!isValidPin(currentPin) || !verifyPinHash(currentPin, existingRow.pinHash)) {
      return { ok: false, error: 'PIN lama tidak sesuai.' }
    }
  }

  const pinHash = hashPin(newPin)
  const requireOnLogin = input.requireOnLogin ?? true
  const requireOnWithdraw = input.requireOnWithdraw ?? true

  await pool.query(
    `
      INSERT INTO "user_security_pins" ("userId", "pinHash", "requireOnLogin", "requireOnWithdraw", "updatedAt")
      VALUES ($1, $2, $3, $4, now())
      ON CONFLICT ("userId") DO UPDATE SET
        "pinHash" = EXCLUDED."pinHash",
        "requireOnLogin" = EXCLUDED."requireOnLogin",
        "requireOnWithdraw" = EXCLUDED."requireOnWithdraw",
        "updatedAt" = now()
    `,
    [user.id, pinHash, requireOnLogin, requireOnWithdraw],
  )

  return { ok: true }
}

export async function updateSecurityPinOptions(input: {
  requireOnLogin: boolean
  requireOnWithdraw: boolean
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const res = await pool.query(
    `
      UPDATE "user_security_pins"
      SET "requireOnLogin" = $2, "requireOnWithdraw" = $3, "updatedAt" = now()
      WHERE "userId" = $1
    `,
    [user.id, Boolean(input.requireOnLogin), Boolean(input.requireOnWithdraw)],
  )
  if ((res.rowCount ?? 0) === 0) {
    return { ok: false, error: 'PIN keamanan belum diaktifkan.' }
  }
  return { ok: true }
}

export async function disableSecurityPin(currentPin: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const existing = await pool.query<{ pinHash: string }>(
    `SELECT "pinHash" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  const row = existing.rows[0]
  if (!row) return { ok: true }

  const pin = String(currentPin ?? '').trim()
  if (!isValidPin(pin) || !verifyPinHash(pin, row.pinHash)) {
    return { ok: false, error: 'PIN saat ini tidak sesuai.' }
  }

  await pool.query(`DELETE FROM "user_security_pins" WHERE "userId" = $1`, [user.id])
  return { ok: true }
}

export async function verifySecurityPin(pin: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const existing = await pool.query<{ pinHash: string }>(
    `SELECT "pinHash" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  const row = existing.rows[0]
  if (!row) return { ok: true }

  const cleaned = String(pin ?? '').trim()
  if (!isValidPin(cleaned)) {
    return { ok: false, error: 'Masukkan 6 digit angka PIN.' }
  }
  if (!verifyPinHash(cleaned, row.pinHash)) {
    return { ok: false, error: 'PIN keamanan salah. Silakan coba lagi.' }
  }
  return { ok: true }
}

export async function assertWithdrawPinIfRequired(userId: string, pin?: string): Promise<void> {
  await ensureSecurityPinTable()
  const existing = await pool.query<{ pinHash: string; requireOnWithdraw: boolean }>(
    `SELECT "pinHash", "requireOnWithdraw" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [userId],
  )
  const row = existing.rows[0]
  if (!row || !row.requireOnWithdraw) return

  const cleaned = String(pin ?? '').trim()
  if (!isValidPin(cleaned)) {
    throw new Error('PIN keamanan 6 digit wajib diisi untuk melakukan penarikan saldo.')
  }
  if (!verifyPinHash(cleaned, row.pinHash)) {
    throw new Error('PIN keamanan salah. Penarikan dibatalkan.')
  }
}
