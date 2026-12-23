import { get } from '@vercel/blob'
import { NextRequest, NextResponse } from 'next/server'
import { and, eq, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments, chatGroupMembers, conversations, groupMessages, messages, posts } from '@/lib/db/schema'

async function canReadAttachment(attachmentId: string, userId: string) {
  const [file] = await db.select().from(attachments).where(eq(attachments.id, attachmentId)).limit(1)
  if (!file) return null
  if (file.ownerId === userId) return file

  const [direct] = await db.select({ id: messages.id })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(and(
      eq(messages.attachmentId, attachmentId),
      or(eq(conversations.participantOneId, userId), eq(conversations.participantTwoId, userId)),
    )).limit(1)
  if (direct) return file

  const [group] = await db.select({ id: groupMessages.id })
    .from(groupMessages)
    .innerJoin(chatGroupMembers, eq(groupMessages.groupId, chatGroupMembers.groupId))
    .where(and(eq(groupMessages.attachmentId, attachmentId), eq(chatGroupMembers.userId, userId)))
    .limit(1)
  if (group) return file

  const [post] = await db.select({ id: posts.id }).from(posts).where(eq(posts.attachmentId, attachmentId)).limit(1)
  return post ? file : null
}

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const attachmentId = request.nextUrl.searchParams.get('id')
  if (!attachmentId || attachmentId.length > 100) return new NextResponse('Not found', { status: 404 })
  const forceDownload = request.nextUrl.searchParams.get('download') === '1'

  try {
    const file = await canReadAttachment(attachmentId, session.user.id)
    if (!file) return new NextResponse('Not found', { status: 404 })
    const result = await get(file.pathname, {
      access: 'private',
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })
    if (!result) return new NextResponse('Not found', { status: 404 })

    const headers = new Headers({
      'Content-Type': file.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-cache',
      ETag: result.blob.etag,
    })
    if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })
    const inlineMedia = !forceDownload && (
      ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'application/pdf'].includes(file.contentType) ||
      file.contentType.startsWith('audio/') ||
      file.contentType.startsWith('video/')
    )
    const name = file.filename.replace(/[\r\n"\\]/g, '_')
    headers.set('Content-Disposition', `${inlineMedia ? 'inline' : 'attachment'}; filename="${name}"`)
    return new NextResponse(result.stream, { headers })
  } catch (error) {
    console.error('Cuit Cuit private file delivery failed', error)
    return NextResponse.json({ error: 'File delivery failed' }, { status: 500 })
  }
}
