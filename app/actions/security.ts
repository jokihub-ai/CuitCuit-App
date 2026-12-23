'use server'

import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import {
  ensureSecurityTables,
  hashPin,
  isValidPin,
  verifyAndTrackPinAttempt,
} from '@/lib/security-pin'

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
  await ensureSecurityTables()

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

  const hasPin = Boolean(pinRow)
  const hasFingerprint = !hasPin && Boolean(bioRow)
  const activeMethod: 'none' | 'pin' | 'fingerprint' = hasPin
    ? 'pin'
    : hasFingerprint
      ? 'fingerprint'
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
  await ensureSecurityTables()

  const newPin = String(input.newPin ?? '').trim()
  if (!isValidPin(newPin)) {
    return { ok: false, error: 'PIN baru harus terdiri dari 6 digit angka.' }
  }

  const existing = await pool.query<{ pinHash: string }>(
    `SELECT "pinHash" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  if (existing.rows[0]) {
    const check = await verifyAndTrackPinAttempt(user.id, input.currentPin ?? '')
    if (!check.ok) return check
  }

  const pinHash = hashPin(newPin)
  const requireOnLogin = input.requireOnLogin ?? true
  const requireOnWithdraw = input.requireOnWithdraw ?? true

  await pool.query(`DELETE FROM "user_security_biometrics" WHERE "userId" = $1`, [user.id])

  await pool.query(
    `
      INSERT INTO "user_security_pins" ("userId", "pinHash", "requireOnLogin", "requireOnWithdraw", "failedAttempts", "lockedUntil", "updatedAt")
      VALUES ($1, $2, $3, $4, 0, NULL, now())
      ON CONFLICT ("userId") DO UPDATE SET
        "pinHash" = EXCLUDED."pinHash",
        "requireOnLogin" = EXCLUDED."requireOnLogin",
        "requireOnWithdraw" = EXCLUDED."requireOnWithdraw",
        "failedAttempts" = 0,
        "lockedUntil" = NULL,
        "updatedAt" = now()
    `,
    [user.id, pinHash, requireOnLogin, requireOnWithdraw],
  )

  return { ok: true }
}

export async function updateSecurityPinOptions(input: {
  requireOnLogin: boolean
  requireOnWithdraw: boolean
  currentPin?: string
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityTables()

  const existingRes = await pool.query<{ requireOnLogin: boolean; requireOnWithdraw: boolean }>(
    `SELECT "requireOnLogin", "requireOnWithdraw" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  const existing = existingRes.rows[0]
  if (!existing) {
    return { ok: false, error: 'PIN keamanan belum diaktifkan.' }
  }

  const nextLogin = Boolean(input.requireOnLogin)
  const nextWithdraw = Boolean(input.requireOnWithdraw)
  const isWeakening =
    (existing.requireOnLogin && !nextLogin) ||
    (existing.requireOnWithdraw && !nextWithdraw)

  if (isWeakening) {
    const check = await verifyAndTrackPinAttempt(user.id, input.currentPin ?? '')
    if (!check.ok) return check
  }

  await pool.query(
    `
      UPDATE "user_security_pins"
      SET "requireOnLogin" = $2, "requireOnWithdraw" = $3, "updatedAt" = now()
      WHERE "userId" = $1
    `,
    [user.id, nextLogin, nextWithdraw],
  )
  return { ok: true }
}

export async function disableSecurityPin(currentPin: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityTables()

  const existing = await pool.query<{ pinHash: string }>(
    `SELECT "pinHash" FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  if (!existing.rows[0]) return { ok: true }

  const check = await verifyAndTrackPinAttempt(user.id, currentPin)
  if (!check.ok) return check

  await pool.query(`DELETE FROM "user_security_pins" WHERE "userId" = $1`, [user.id])
  return { ok: true }
}

export async function verifySecurityPin(pin: string): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  return verifyAndTrackPinAttempt(user.id, pin)
}

export async function enableSecurityFingerprint(input: {
  credentialId: string
  deviceLabel?: string
  requireOnLogin?: boolean
  requireOnWithdraw?: boolean
  currentPin?: string
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityTables()

  const existingPin = await pool.query(
    `SELECT 1 FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  if (existingPin.rows[0]) {
    const check = await verifyAndTrackPinAttempt(user.id, input.currentPin ?? '')
    if (!check.ok) return check
  }

  // Dinonaktifkan hingga verifikasi WebAuthn sisi server (challenge + signature/public key) diimplementasikan.
  return {
    ok: false,
    error: 'Aktivasi biometrik memerlukan verifikasi WebAuthn server terlebih dahulu. Gunakan PIN 6 digit untuk keamanan optimal.',
  }
}

export async function updateSecurityFingerprintOptions(input: {
  requireOnLogin: boolean
  requireOnWithdraw: boolean
}): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityTables()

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

export async function disableSecurityFingerprint(
  currentPin?: string,
): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser()
  await ensureSecurityTables()

  const existingPin = await pool.query(
    `SELECT 1 FROM "user_security_pins" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  if (existingPin.rows[0]) {
    const check = await verifyAndTrackPinAttempt(user.id, currentPin ?? '')
    if (!check.ok) return check
  }

  await pool.query(`DELETE FROM "user_security_biometrics" WHERE "userId" = $1`, [user.id])
  return { ok: true }
}

export async function changeUserEmailPassword(input: {
  currentPassword: string
  newPassword: string
}): Promise<{ ok: boolean; error?: string; nextAllowedAt?: string }> {
  const user = await requireUser()
  await ensureSecurityTables()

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
        revokeOtherSessions: true,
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
