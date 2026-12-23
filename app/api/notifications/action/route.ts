import { NextRequest, NextResponse } from 'next/server'
import { and, eq, ne, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { conversations, messages } from '@/lib/db/schema'
import { toggleMuteThread } from '@/app/actions/features'
import { isTrustedAppOrigin } from '@/lib/auth-origin'

export async function POST(request: NextRequest) {
  if (!(await isTrustedAppOrigin(request))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const payload = (await request.json()) as {
      action?: string
      conversationId?: string
      body?: string
    }
    const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : ''
    if (!conversationId || conversationId.length > 100) {
      return NextResponse.json({ error: 'Invalid conversation' }, { status: 400 })
    }

    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.id, conversationId),
          or(
            eq(conversations.participantOneId, session.user.id),
            eq(conversations.participantTwoId, session.user.id),
          ),
        ),
      )
      .limit(1)

    if (!conversation) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    if (payload.action === 'mark-read') {
      await db
        .update(messages)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(messages.conversationId, conversationId),
            ne(messages.senderId, session.user.id),
          ),
        )
      return NextResponse.json({ ok: true })
    }

    if (payload.action === 'mute') {
      const res = await toggleMuteThread('conversation', conversationId)
      return NextResponse.json({ ok: true, muted: res.muted })
    }

    if (payload.action === 'reply') {
      const cleanBody = typeof payload.body === 'string' ? payload.body.trim() : ''
      if (!cleanBody || cleanBody.length > 4000) {
        return NextResponse.json({ error: 'Invalid reply' }, { status: 400 })
      }
      await db.insert(messages).values({
        id: crypto.randomUUID(),
        conversationId,
        senderId: session.user.id,
        body: cleanBody,
        attachmentId: null,
      })
      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, conversationId))
      await db
        .update(messages)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(messages.conversationId, conversationId),
            ne(messages.senderId, session.user.id),
          ),
        )
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 })
  } catch {
    return NextResponse.json({ error: 'Action failed' }, { status: 500 })
  }
}
