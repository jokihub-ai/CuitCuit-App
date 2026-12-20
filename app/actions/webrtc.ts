'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, desc, eq, gte, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { callLogs, users } from '@/lib/db/schema'

export type SignalType = 'offer' | 'answer' | 'ice' | 'reject' | 'hangup'

export type CallSignalRecord = {
  id: string
  callId: string
  senderId: string
  recipientId: string
  signalType: SignalType
  payload: string
  createdAt: string
}

export type IncomingCallInfo = {
  callId: string
  callerId: string
  callerName: string
  callerImage: string | null
  conversationId: string | null
  callType: 'voice' | 'video'
  createdAt: string
}

let signalsTableReady: Promise<void> | null = null

async function ensureCallSignalsTable() {
  if (!signalsTableReady) {
    signalsTableReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS "call_signals" (
          "id" text PRIMARY KEY NOT NULL,
          "callId" text NOT NULL,
          "senderId" text NOT NULL,
          "recipientId" text NOT NULL,
          "signalType" text NOT NULL,
          "payload" text DEFAULT '' NOT NULL,
          "createdAt" timestamp DEFAULT now() NOT NULL
        );
        CREATE INDEX IF NOT EXISTS "call_signals_call_idx" ON "call_signals" ("callId", "createdAt");
      `)
    })().catch((err) => {
      signalsTableReady = null
      throw err
    })
  }
  await signalsTableReady
}

function makeId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

async function getOptionalUser() {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    return session?.user ?? null
  } catch {
    return null
  }
}

async function requireUser() {
  const user = await getOptionalUser()
  if (!user?.id) throw new Error('Silakan masuk terlebih dahulu.')
  return user
}

export async function initiateWebRTCCall(params: {
  calleeId: string
  conversationId?: string
  callType: 'voice' | 'video'
}): Promise<{ callId: string }> {
  const user = await requireUser()
  await ensureCallSignalsTable()

  const callId = makeId('call')
  await db.insert(callLogs).values({
    id: callId,
    callerId: user.id,
    calleeId: params.calleeId,
    conversationId: params.conversationId ?? null,
    callType: params.callType === 'video' ? 'video' : 'voice',
    status: 'started',
    durationSeconds: 0,
  })

  return { callId }
}

export async function sendCallSignal(params: {
  callId: string
  recipientId: string
  signalType: SignalType
  payload?: string
}): Promise<void> {
  const user = await requireUser()
  await ensureCallSignalsTable()

  await pool.query(
    `INSERT INTO "call_signals" ("id", "callId", "senderId", "recipientId", "signalType", "payload")
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      makeId('sig'),
      params.callId,
      user.id,
      params.recipientId,
      params.signalType,
      params.payload ?? '',
    ],
  )
}

export async function pollCallSignals(params: {
  callId: string
  seenIds: string[]
}): Promise<CallSignalRecord[]> {
  const user = await requireUser()
  await ensureCallSignalsTable()

  const result = await pool.query<{
    id: string
    callId: string
    senderId: string
    recipientId: string
    signalType: SignalType
    payload: string
    createdAt: Date | string
  }>(
    `SELECT "id", "callId", "senderId", "recipientId", "signalType", "payload", "createdAt"
     FROM "call_signals"
     WHERE "callId" = $1 AND "senderId" <> $2
     ORDER BY "createdAt" ASC`,
    [params.callId, user.id],
  )

  const seenSet = new Set(params.seenIds)
  return result.rows
    .filter((row) => !seenSet.has(row.id))
    .map((row) => ({
      id: row.id,
      callId: row.callId,
      senderId: row.senderId,
      recipientId: row.recipientId,
      signalType: row.signalType,
      payload: row.payload,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }))
}

export async function getIncomingCall(): Promise<IncomingCallInfo | null> {
  const user = await getOptionalUser()
  if (!user?.id) return null

  try {
    await ensureCallSignalsTable()
    const cutoff = new Date(Date.now() - 60_000)

    const [row] = await db
      .select()
      .from(callLogs)
      .where(
        and(
          eq(callLogs.calleeId, user.id),
          eq(callLogs.status, 'started'),
          gte(callLogs.createdAt, cutoff),
        ),
      )
      .orderBy(desc(callLogs.createdAt))
      .limit(1)

    if (!row) return null

    const [caller] = await db
      .select({ id: users.id, name: users.name, image: users.image })
      .from(users)
      .where(eq(users.id, row.callerId))
      .limit(1)

    return {
      callId: row.id,
      callerId: row.callerId,
      callerName: caller?.name ?? 'Pengguna Cuit Cuit',
      callerImage: caller?.image ?? null,
      conversationId: row.conversationId ?? null,
      callType: row.callType === 'video' ? 'video' : 'voice',
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    }
  } catch {
    return null
  }
}

export async function updateWebRTCCallStatus(params: {
  callId: string
  status: 'active' | 'ended' | 'missed' | 'rejected'
  durationSeconds?: number
}): Promise<void> {
  const user = await requireUser()
  const safeDuration =
    typeof params.durationSeconds === 'number'
      ? Math.max(0, Math.min(86400, Math.floor(params.durationSeconds)))
      : undefined

  const updates: { status: string; durationSeconds?: number } = {
    status: params.status,
  }
  if (safeDuration !== undefined) {
    updates.durationSeconds = safeDuration
  }

  await db
    .update(callLogs)
    .set(updates)
    .where(
      and(
        eq(callLogs.id, params.callId),
        or(eq(callLogs.callerId, user.id), eq(callLogs.calleeId, user.id)),
      ),
    )
}
