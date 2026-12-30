'use server'

import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'

export type UserRbtConfig = {
  enabled: boolean
  title: string
  audioDataUrl: string
}

const MAX_RBT_BYTES = 500 * 1024 // 500 KB
const MAX_AUDIO_DATA_URL_LENGTH = 700_000 // 500 KB audio file encoded as base64 data URL

let rbtTableReady = false

async function ensureRbtTable() {
  if (rbtTableReady) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "user_rbt" (
      "userId" TEXT PRIMARY KEY,
      "enabled" BOOLEAN NOT NULL DEFAULT true,
      "title" TEXT NOT NULL DEFAULT '',
      "audioDataUrl" TEXT NOT NULL DEFAULT '',
      "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `)
  rbtTableReady = true
}

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user
}

export async function getMyRbt(): Promise<UserRbtConfig> {
  const user = await requireUser()
  await ensureRbtTable()
  const res = await pool.query<{
    enabled: boolean
    title: string
    audioDataUrl: string
  }>(
    `SELECT "enabled", "title", "audioDataUrl" FROM "user_rbt" WHERE "userId" = $1 LIMIT 1`,
    [user.id],
  )
  const row = res.rows[0]
  if (!row) {
    return { enabled: true, title: '', audioDataUrl: '' }
  }
  return {
    enabled: Boolean(row.enabled),
    title: row.title || '',
    audioDataUrl: row.audioDataUrl || '',
  }
}

export async function saveMyRbt(input: {
  enabled: boolean
  title: string
  audioDataUrl: string
}): Promise<{ ok: true; data: UserRbtConfig }> {
  const user = await requireUser()
  await ensureRbtTable()

  const cleanTitle = (input.title ?? '').trim().slice(0, 80)
  const rawAudio = (input.audioDataUrl ?? '').trim()

  if (rawAudio) {
    if (!/^data:audio\/[a-zA-Z0-9.+-]+;base64,/i.test(rawAudio)) {
      throw new Error('Format file harus berupa audio (MP3, WAV, M4A, OGG).')
    }
    if (rawAudio.length > MAX_AUDIO_DATA_URL_LENGTH) {
      throw new Error('Ukuran file audio terlalu besar. Maksimal 500 KB.')
    }
    const base64Part = rawAudio.slice(rawAudio.indexOf(',') + 1)
    const padding = base64Part.endsWith('==') ? 2 : base64Part.endsWith('=') ? 1 : 0
    const decodedBytes = Math.floor((base64Part.length * 3) / 4) - padding
    if (decodedBytes > MAX_RBT_BYTES) {
      throw new Error('Ukuran file audio terlalu besar. Maksimal 500 KB.')
    }
  }

  const enabled = Boolean(input.enabled) && Boolean(rawAudio)

  await pool.query(
    `INSERT INTO "user_rbt" ("userId", "enabled", "title", "audioDataUrl", "updatedAt")
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT ("userId") DO UPDATE SET
       "enabled" = EXCLUDED."enabled",
       "title" = EXCLUDED."title",
       "audioDataUrl" = EXCLUDED."audioDataUrl",
       "updatedAt" = NOW()`,
    [user.id, enabled, cleanTitle, rawAudio],
  )

  return {
    ok: true,
    data: { enabled, title: cleanTitle, audioDataUrl: rawAudio },
  }
}

export async function deleteMyRbt(): Promise<{ ok: true }> {
  const user = await requireUser()
  await ensureRbtTable()
  await pool.query(`DELETE FROM "user_rbt" WHERE "userId" = $1`, [user.id])
  return { ok: true }
}

/**
 * Mengambil Nada Dering Pribadi (RBT) milik pengguna yang sedang dipanggil (callee).
 * Dipanggil oleh sisi penelepon saat melakukan panggilan suara/video keluar.
 */
export async function getPeerRbt(peerId: string): Promise<{ title: string; audioDataUrl: string } | null> {
  await requireUser()
  if (!peerId || typeof peerId !== 'string' || peerId.length > 120) return null
  await ensureRbtTable()
  const res = await pool.query<{
    enabled: boolean
    title: string
    audioDataUrl: string
  }>(
    `SELECT "enabled", "title", "audioDataUrl" FROM "user_rbt" WHERE "userId" = $1 LIMIT 1`,
    [peerId],
  )
  const row = res.rows[0]
  if (!row || !row.enabled || !row.audioDataUrl) return null
  return {
    title: row.title || 'Nada Dering Pribadi',
    audioDataUrl: row.audioDataUrl,
  }
}
