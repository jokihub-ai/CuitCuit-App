'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

const PASSWORD_CHANGE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000 // 1 minggu (7 hari)

export type SecurityPinStatus = {
  userId: string
  userEmail: string
  userName: string
  hasPin: boolean
  requireOnLogin: boolean
  requireOnWithdraw: boolean
  hasFingerprint: boolean
  fingerprintCredentialId: string | null
  fingerprintDeviceLabel: string | null
  fingerprintRequireOnLogin: boolean
  fingerprintRequireOnWithdraw: boolean
  activeMethod: 'none' | 'pin' | 'fingerprint'
  googleLinked: boolean
  hasPasswordAccount: boolean
  passwordLastChangedAt: string | null
  passwordNextAllowedAt: string | null
  canChangePassword: boolean
  passwordCooldownRemainingDays: number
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

  const [pinRes, bioRes, accRes, pwdMetaRes] = await Promise.all([
    pool.query<{ requireOnLogin: boolean; requireOnWithdraw: boolean }>(
      `SELECT "requireOnLogin", "requireOnWithdraw" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
      [user.id],
    ),
    pool.query<{
      credentialId: string
      deviceLabel: string
      requireOnLogin: boolean
      requireOnWithdraw: boolean
    }>(
      `SELECT "credentialId", "deviceLabel", "requireOnLogin", "requireOnWithdraw" FROM "user_security_biometrics" WHERE "userId" = $1 LIMIT 1`,
      [user.id],
    ),
    pool.query<{ providerId: string }>(
      `SELECT "providerId" FROM "account" WHERE "userId" = $1`,
      [user.id],
    ),
    pool.query<{ lastChangedAt: Date | string }>(
      `SELECT "lastChangedAt" FROM "user_password_meta" WHERE "userId" = $1 LIMIT 1`,
      [user.id],
    ),
  ])

  const pinRow = pinRes.rows[0]
  const bioRow = bioRes.rows[0]
  const providers = new Set(accRes.rows.map((r) => String(r.providerId).toLowerCase()))
  const hasPasswordAccount = providers.has('credential') || providers.has('email-password')

  // Mutual exclusivity safeguard: jika keduanya somehow ada, prioritaskan sidik jari
  const hasFingerprint = Boolean(bioRow)
  const hasPin = !hasFingerprint && Boolean(pinRow)
  const activeMethod: 'none' | 'pin' | 'fingerprint' = hasFingerprint
    ? 'fingerprint'
    : hasPin
      ? 'pin'
      : 'none'

  let passwordLastChangedAt: string | null = null
  let passwordNextAllowedAt: string | null = null
  let canChangePassword = hasPasswordAccount
  let passwordCooldownRemainingDays = 0

  const metaRow = pwdMetaRes.rows[0]
  if (metaRow?.lastChangedAt) {
    const lastMs = new Date(metaRow.lastChangedAt).getTime()
    if (!Number.isNaN(lastMs)) {
      passwordLastChangedAt = new Date(lastMs).toISOString()
      const nextMs = lastMs + PASSWORD_CHANGE_COOLDOWN_MS
      const nowMs = Date.now()
      if (nowMs < nextMs) {
        canChangePassword = false
        passwordNextAllowedAt = new Date(nextMs).toISOString()
        passwordCooldownRemainingDays = Math.max(1, Math.ceil((nextMs - nowMs) / (24 * 60 * 60 * 1000)))
      }
    }
  }

  return {
    userId: user.id,
    userEmail: user.email || '',
    userName: user.name || '',
    hasPin,
    requireOnLogin: hasPin && pinRow ? Boolean(pinRow.requireOnLogin) : false,
    requireOnWithdraw: hasPin && pinRow ? Boolean(pinRow.requireOnWithdraw) : false,
    hasFingerprint,
    fingerprintCredentialId: bioRow?.credentialId ?? null,
    fingerprintDeviceLabel: bioRow?.deviceLabel ?? null,
    fingerprintRequireOnLogin: bioRow ? Boolean(bioRow.requireOnLogin) : false,
    fingerprintRequireOnWithdraw: bioRow ? Boolean(bioRow.requireOnWithdraw) : false,
    activeMethod,
    googleLinked: providers.has('google'),
    hasPasswordAccount,
    passwordLastChangedAt,
    passwordNextAllowedAt,
    canChangePassword,
    passwordCooldownRemainingDays,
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

  // Jika PIN diaktifkan, sidik jari otomatis dinonaktifkan (saling eksklusif).
  await pool.query(`DELETE FROM "user_security_biometrics" WHERE "userId" = $1`, [user.id])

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

export async function enableSecurityFingerprint(input: {
  credentialId: string
  deviceLabel?: string
  requireOnLogin?: boolean
  requireOnWithdraw?: boolean
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const credentialId = String(input.credentialId ?? '').trim()
  if (!credentialId) {
    return { ok: false, error: 'Data sidik jari tidak valid.' }
  }
  const deviceLabel = String(input.deviceLabel ?? 'Perangkat').trim().slice(0, 80) || 'Perangkat'
  const requireOnLogin = input.requireOnLogin ?? true
  const requireOnWithdraw = input.requireOnWithdraw ?? true

  // Jika sidik jari diaktifkan, PIN otomatis dinonaktifkan (saling eksklusif).
  await pool.query(`DELETE FROM "user_security_pins" WHERE "userId" = $1`, [user.id])

  await pool.query(
    `
      INSERT INTO "user_security_biometrics" ("userId", "credentialId", "deviceLabel", "requireOnLogin", "requireOnWithdraw", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, now())
      ON CONFLICT ("userId") DO UPDATE SET
        "credentialId" = EXCLUDED."credentialId",
        "deviceLabel" = EXCLUDED."deviceLabel",
        "requireOnLogin" = EXCLUDED."requireOnLogin",
        "requireOnWithdraw" = EXCLUDED."requireOnWithdraw",
        "updatedAt" = now()
    `,
    [user.id, credentialId, deviceLabel, requireOnLogin, requireOnWithdraw],
  )

  return { ok: true }
}

export async function updateSecurityFingerprintOptions(input: {
  requireOnLogin: boolean
  requireOnWithdraw: boolean
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const res = await pool.query(
    `
      UPDATE "user_security_biometrics"
      SET "requireOnLogin" = $2, "requireOnWithdraw" = $3, "updatedAt" = now()
      WHERE "userId" = $1
    `,
    [user.id, Boolean(input.requireOnLogin), Boolean(input.requireOnWithdraw)],
  )
  if ((res.rowCount ?? 0) === 0) {
    return { ok: false, error: 'Keamanan sidik jari belum diaktifkan.' }
  }
  return { ok: true }
}

export async function disableSecurityFingerprint(): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()
  await pool.query(`DELETE FROM "user_security_biometrics" WHERE "userId" = $1`, [user.id])
  return { ok: true }
}

export async function assertWithdrawPinIfRequired(userId: string, pin?: string): Promise<void> {
  await ensureSecurityPinTable()

  // Jika sidik jari aktif, PIN tidak aktif sehingga pengecekan PIN dilewati.
  const bioRes = await pool.query<{ userId: string }>(
    `SELECT "userId" FROM "user_security_biometrics" WHERE "userId" = $1 LIMIT 1`,
    [userId],
  )
  if (bioRes.rows[0]) return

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

export async function changeUserEmailPassword(input: {
  currentPassword: string
  newPassword: string
}): Promise<{ ok: boolean; error?: string; nextAllowedAt?: string }> {
  const user = await requireUser()
  await ensureSecurityPinTable()

  const currentPassword = String(input.currentPassword ?? '')
  const newPassword = String(input.newPassword ?? '')

  if (!currentPassword) {
    return { ok: false, error: 'Kata sandi saat ini wajib diisi.' }
  }
  if (newPassword.length < 8) {
    return { ok: false, error: 'Kata sandi baru minimal 8 karakter.' }
  }
  if (currentPassword === newPassword) {
    return { ok: false, error: 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.' }
  }

  const accRes = await pool.query<{ providerId: string }>(
    `SELECT "providerId" FROM "account" WHERE "userId" = $1`,
    [user.id],
  )
  const providers = new Set(accRes.rows.map((r) => String(r.providerId).toLowerCase()))
  if (!providers.has('credential') && !providers.has('email-password')) {
    return { ok: false, error: 'Akun Anda login melalui Google dan tidak memiliki kata sandi email.' }
  }

  // Batas ganti password minimal 1 minggu (7 hari) sekali
  const metaRes = await pool.query<{ lastChangedAt: Date | string }>(
    `SELECT "lastChangedAt" FROM "user_password_meta" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  const lastRow = metaRes.rows[0]
  if (lastRow?.lastChangedAt) {
    const lastMs = new Date(lastRow.lastChangedAt).getTime()
    const nextMs = lastMs + PASSWORD_CHANGE_COOLDOWN_MS
    const nowMs = Date.now()
    if (!Number.isNaN(lastMs) && nowMs < nextMs) {
      const remainingDays = Math.max(1, Math.ceil((nextMs - nowMs) / (24 * 60 * 60 * 1000)))
      return {
        ok: false,
        error: `Kata sandi hanya dapat diganti minimal 1 minggu (7 hari) sekali. Anda dapat mengganti lagi dalam ${remainingDays} hari.`,
        nextAllowedAt: new Date(nextMs).toISOString(),
      }
    }
  }

  try {
    await auth.api.changePassword({
      body: {
        currentPassword,
        newPassword,
        revokeOtherSessions: false,
      },
      headers: await headers(),
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (/invalid password|incorrect/i.test(msg)) {
      return { ok: false, error: 'Kata sandi saat ini salah.' }
    }
    return { ok: false, error: msg || 'Gagal mengubah kata sandi. Periksa kata sandi saat ini.' }
  }

  await pool.query(
    `
      INSERT INTO "user_password_meta" ("userId", "lastChangedAt")
      VALUES ($1, now())
      ON CONFLICT ("userId") DO UPDATE SET
        "lastChangedAt" = now()
    `,
    [user.id],
  )

  return {
    ok: true,
    nextAllowedAt: new Date(Date.now() + PASSWORD_CHANGE_COOLDOWN_MS).toISOString(),
  }
}
