'use server'

import crypto from 'node:crypto'
import { headers } from 'next/headers'
import { and, desc, eq, gte, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { callLogs, users } from '@/lib/db/schema'

export type SignalType = 'offer' | 'answer' | 'ice' | 'ringing' | 'reject' | 'hangup'

export type CallSignalRecord = {
  id: string
  callId: string
  senderId: string
  recipientId: string
  signalType: SignalType
  payload: string
  createdAt: string
}

export type CallPollState = {
  callStatus: 'started' | 'active' | 'ended' | 'missed' | 'rejected'
  signals: CallSignalRecord[]
}

export type IncomingCallInfo = {
  callId: string
  callerId: string
  calleeId: string
  callerName: string
  callerImage: string | null
  conversationId: string | null
  isMultiCall: boolean
  roomId: string | null
  callType: 'voice' | 'video'
  createdAt: string
}

export type MultiCallParticipant = {
  userId: string
  name: string
  image: string | null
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

async function assertCallParticipant(callId: string, userId: string): Promise<boolean> {
  const res = await pool.query<{ id: string }>(
    `SELECT "id" FROM "call_logs"
     WHERE ("id" = $1 OR "conversationId" = $1)
       AND ("callerId" = $2 OR "calleeId" = $2)
     LIMIT 1`,
    [callId, userId],
  )
  return res.rows.length > 0
}

export async function sendCallSignal(params: {
  callId: string
  recipientId: string
  signalType: SignalType
  payload?: string
}): Promise<void> {
  const user = await requireUser()
  await ensureCallSignalsTable()
  if (!(await assertCallParticipant(params.callId, user.id))) {
    throw new Error('Forbidden')
  }

  await pool.query(
    `INSERT INTO "call_signals" ("id", "callId", "senderId", "recipientId", "signalType", "payload")
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      makeId('sig'),
      params.callId,
      user.id,
      params.recipientId,
      params.signalType,
      String(params.payload ?? '').slice(0, 65536),
    ],
  )
}

export async function sendIceCandidatesBatch(params: {
  callId: string
  recipientId: string
  candidates: string[]
}): Promise<void> {
  if (params.candidates.length === 0) return
  const user = await requireUser()
  await ensureCallSignalsTable()
  if (!(await assertCallParticipant(params.callId, user.id))) {
    throw new Error('Forbidden')
  }

  const safeCandidates = params.candidates.slice(0, 50)
  const valuesSql: string[] = []
  const args: string[] = []
  let idx = 1
  for (const payload of safeCandidates) {
    valuesSql.push(`($${idx++}, $${idx++}, $${idx++}, $${idx++}, 'ice', $${idx++})`)
    args.push(makeId('sig'), params.callId, user.id, params.recipientId, String(payload ?? '').slice(0, 4096))
  }

  await pool.query(
    `INSERT INTO "call_signals" ("id", "callId", "senderId", "recipientId", "signalType", "payload")
     VALUES ${valuesSql.join(', ')}`,
    args,
  )
}

export async function pollCallState(params: {
  callId: string
  seenIds: string[]
}): Promise<CallPollState> {
  const user = await requireUser()
  await ensureCallSignalsTable()
  if (!(await assertCallParticipant(params.callId, user.id))) {
    return { callStatus: 'ended', signals: [] }
  }

  const [statusRes, signalRes] = await Promise.all([
    pool.query<{ status: string }>(
      `SELECT "status" FROM "call_logs"
       WHERE "id" = $1 AND ("callerId" = $2 OR "calleeId" = $2)
       LIMIT 1`,
      [params.callId, user.id],
    ),
    pool.query<{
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
    ),
  ])

  const rawStatus = statusRes.rows[0]?.status ?? 'ended'
  const callStatus: CallPollState['callStatus'] =
    rawStatus === 'active'
      ? 'active'
      : rawStatus === 'started'
        ? 'started'
        : rawStatus === 'rejected'
          ? 'rejected'
          : rawStatus === 'missed'
            ? 'missed'
            : 'ended'

  const seenSet = new Set(params.seenIds)
  const signals = signalRes.rows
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

  return { callStatus, signals }
}

export async function pollCallSignals(params: {
  callId: string
  seenIds: string[]
}): Promise<CallSignalRecord[]> {
  const state = await pollCallState(params)
  return state.signals
}

export async function getIncomingCall(): Promise<IncomingCallInfo | null> {
  const user = await getOptionalUser()
  if (!user?.id) return null

  try {
    await ensureCallSignalsTable()
    const cutoff = new Date(Date.now() - 55_000)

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

    // Acknowledge that the recipient's device is reachable so the caller shows 'Berdering…'
    const isMultiCall = Boolean(row.conversationId?.startsWith('mcall_'))
    if (!isMultiCall) {
      const existingRing = await pool.query<{ id: string }>(
        `SELECT "id" FROM "call_signals"
         WHERE "callId" = $1 AND "senderId" = $2 AND "signalType" = 'ringing'
         LIMIT 1`,
        [row.id, user.id],
      )
      if (existingRing.rows.length === 0) {
        await pool.query(
          `INSERT INTO "call_signals" ("id", "callId", "senderId", "recipientId", "signalType", "payload")
           VALUES ($1, $2, $3, $4, 'ringing', '')`,
          [makeId('sig'), row.id, user.id, row.callerId],
        )
      }
    }
    return {
      callId: row.id,
      callerId: row.callerId,
      calleeId: user.id,
      callerName: caller?.name ?? 'Pengguna Cuit Cuit',
      callerImage: caller?.image ?? null,
      conversationId: row.conversationId ?? null,
      isMultiCall,
      roomId: isMultiCall ? row.conversationId : null,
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


export async function initiateMultiWebRTCCall(params: {
  calleeIds: string[]
  callType: 'voice' | 'video'
}): Promise<{ roomId: string; participants: MultiCallParticipant[] }> {
  const user = await requireUser()
  await ensureCallSignalsTable()

  const uniqueCallees = Array.from(
    new Set(params.calleeIds.map((id) => id.trim()).filter((id) => id && id !== user.id)),
  ).slice(0, 8)

  if (uniqueCallees.length === 0) {
    throw new Error('Pilih minimal 1 kontak untuk dipanggil.')
  }

  const roomId = makeId('mcall')
  const safeType = params.callType === 'video' ? 'video' : 'voice'

  await Promise.all(
    uniqueCallees.map((calleeId) =>
      db.insert(callLogs).values({
        id: makeId('call'),
        callerId: user.id,
        calleeId,
        conversationId: roomId,
        callType: safeType,
        status: 'started',
        durationSeconds: 0,
      }),
    ),
  )

  const allIds = [user.id, ...uniqueCallees]
  const userRows = await pool.query<{ id: string; name: string; image: string | null }>(
    `SELECT "id", "name", "image" FROM "user" WHERE "id" = ANY($1::text[])`,
    [allIds],
  )
  const map = new Map(userRows.rows.map((r) => [r.id, r]))
  const participants: MultiCallParticipant[] = allIds.map((id) => ({
    userId: id,
    name: map.get(id)?.name ?? 'Pengguna Cuit Cuit',
    image: map.get(id)?.image ?? null,
  }))

  return { roomId, participants }
}

export async function getMultiCallParticipants(roomId: string): Promise<MultiCallParticipant[]> {
  const user = await requireUser()
  if (!(await assertCallParticipant(roomId, user.id))) {
    return []
  }
  const rows = await pool.query<{ callerId: string; calleeId: string }>(
    `SELECT "callerId", "calleeId" FROM "call_logs" WHERE "conversationId" = $1`,
    [roomId],
  )
  const ids = new Set<string>()
  for (const r of rows.rows) {
    if (r.callerId) ids.add(r.callerId)
    if (r.calleeId) ids.add(r.calleeId)
  }
  if (ids.size === 0) return []
  const userRows = await pool.query<{ id: string; name: string; image: string | null }>(
    `SELECT "id", "name", "image" FROM "user" WHERE "id" = ANY($1::text[])`,
    [Array.from(ids)],
  )
  return userRows.rows.map((r) => ({
    userId: r.id,
    name: r.name,
    image: r.image ?? null,
  }))
}

export async function pollMultiCallSignals(params: {
  roomId: string
  seenIds: string[]
}): Promise<{ signals: CallSignalRecord[]; activeCount: number }> {
  const user = await requireUser()
  await ensureCallSignalsTable()
  if (!(await assertCallParticipant(params.roomId, user.id))) {
    return { signals: [], activeCount: 0 }
  }

  const [signalRes, countRes] = await Promise.all([
    pool.query<{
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
       WHERE "callId" = $1
         AND "senderId" <> $2
         AND ("recipientId" = $2 OR "recipientId" = '*')
       ORDER BY "createdAt" ASC`,
      [params.roomId, user.id],
    ),
    pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM "call_logs"
       WHERE "conversationId" = $1 AND "status" IN ('started', 'active')`,
      [params.roomId],
    ),
  ])

  const seenSet = new Set(params.seenIds)
  const signals = signalRes.rows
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

  return {
    signals,
    activeCount: Number(countRes.rows[0]?.cnt ?? 0),
  }
}

export async function updateMultiCallMemberStatus(params: {
  roomId: string
  status: 'active' | 'ended' | 'missed' | 'rejected'
  durationSeconds?: number
}): Promise<void> {
  const user = await requireUser()
  const safeDuration =
    typeof params.durationSeconds === 'number'
      ? Math.max(0, Math.min(86400, Math.floor(params.durationSeconds)))
      : 0

  if (params.status === 'active') {
    await pool.query(
      `UPDATE "call_logs" SET "status" = 'active'
       WHERE "conversationId" = $1 AND ("calleeId" = $2 OR "callerId" = $2)`,
      [params.roomId, user.id],
    )
    return
  }

  await pool.query(
    `UPDATE "call_logs" SET "status" = $3, "durationSeconds" = GREATEST("durationSeconds", $4)
     WHERE "conversationId" = $1 AND ("calleeId" = $2 OR "callerId" = $2)`,
    [params.roomId, user.id, params.status, safeDuration],
  )
}
