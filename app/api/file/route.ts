import { NextRequest, NextResponse } from 'next/server'
import { and, eq, or } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments, chatGroupMembers, conversations, groupMessages, messages, posts } from '@/lib/db/schema'
import { createLocalReadStream, statLocalFile } from '@/lib/local-storage'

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

function parseRangeHeader(rangeHeader: string, totalSize: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim())
  if (!match) return null
  const startStr = match[1]
  const endStr = match[2]
  if (!startStr && !endStr) return null

  let start = startStr ? Number.parseInt(startStr, 10) : 0
  let end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1

  if (!startStr && endStr) {
    const suffixLength = Number.parseInt(endStr, 10)
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null
    start = Math.max(0, totalSize - suffixLength)
    end = totalSize - 1
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return null
  }
  return { start, end: Math.min(end, totalSize - 1) }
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

    const localMeta = await statLocalFile(file.pathname)
    if (!localMeta) return new NextResponse('Not found', { status: 404 })

    const headers = new Headers({
      'Content-Type': file.contentType,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, max-age=3600, stale-while-revalidate=86400',
      'Accept-Ranges': 'bytes',
      ETag: localMeta.etag,
    })

    if (request.headers.get('if-none-match') === localMeta.etag) {
      return new NextResponse(null, { status: 304, headers })
    }

    const inlineMedia = !forceDownload && (
      ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'application/pdf'].includes(file.contentType) ||
      file.contentType.startsWith('audio/') ||
      file.contentType.startsWith('video/')
    )
    const name = file.filename.replace(/[\r\n"\\]/g, '_')
    headers.set('Content-Disposition', `${inlineMedia ? 'inline' : 'attachment'}; filename="${name}"`)

    const rangeHeader = request.headers.get('range')
    if (rangeHeader) {
      const range = parseRangeHeader(rangeHeader, localMeta.size)
      if (!range) {
        headers.set('Content-Range', `bytes */${localMeta.size}`)
        return new NextResponse(null, { status: 416, headers })
      }
      const chunkLength = range.end - range.start + 1
      headers.set('Content-Range', `bytes ${range.start}-${range.end}/${localMeta.size}`)
      headers.set('Content-Length', String(chunkLength))
      const stream = createLocalReadStream(localMeta.fullPath, range)
      return new NextResponse(stream, { status: 206, headers })
    }

    headers.set('Content-Length', String(localMeta.size))
    const stream = createLocalReadStream(localMeta.fullPath)
    return new NextResponse(stream, { headers })
  } catch (error) {
    console.error('CuitCuit local file delivery failed', error)
    return NextResponse.json({ error: 'File delivery failed' }, { status: 500 })
  }
}
