import { createHash, randomUUID } from 'node:crypto'
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse, type NextRequest } from 'next/server'
import { and, count, eq, gte } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments } from '@/lib/db/schema'
import { isTrustedAppOrigin } from '@/lib/auth-origin'
import { MAX_ATTACHMENT_SIZE } from '@/lib/attachment-utils'

const ALLOWED_CONTENT_TYPES = [
  // Images
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
  'image/heif',
  // Video
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
  'video/3gpp',
  'video/x-msvideo',
  // Audio
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/mpeg',
  'audio/aac',
  'audio/flac',
  // Documents & Office
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  // Text & Data
  'text/plain',
  'text/csv',
  'text/markdown',
  'text/xml',
  'application/xml',
  'application/json',
  // Archives
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  'application/octet-stream',
]

const BLOCKED_EXTENSIONS = new Set([
  'html', 'htm', 'xhtml', 'svg', 'svgz', 'js', 'mjs', 'cjs', 'php', 'phtml',
  'asp', 'aspx', 'jsp', 'exe', 'bat', 'cmd', 'sh', 'ps1', 'dll', 'msi', 'jar',
])

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100).replace(/^\.+/, '') || 'file'
}

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const owner = createHash('sha256').update(session.user.id).digest('hex')
  return NextResponse.json({ prefix: `users/${owner}/` })
}

export async function POST(request: NextRequest) {
  if (!(await isTrustedAppOrigin(request))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: HandleUploadBody
  try {
    body = (await request.json()) as HandleUploadBody
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 })
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user) {
          throw new Error('Unauthorized')
        }

        const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
        const [usage] = await db
          .select({ total: count() })
          .from(attachments)
          .where(and(eq(attachments.ownerId, session.user.id), gte(attachments.createdAt, since)))
        if ((usage?.total ?? 0) >= 50) {
          throw new Error('Batas unggahan harian tercapai.')
        }

        const owner = createHash('sha256').update(session.user.id).digest('hex')
        const rawName = pathname.split('/').pop() || 'file'
        const cleanedName = safeFilename(rawName)
        const expectedPrefix = `users/${owner}/`
        const safePathname = pathname.startsWith(expectedPrefix)
          ? pathname
          : `${expectedPrefix}${randomUUID()}-${cleanedName}`

        if (!pathname.startsWith(expectedPrefix) || pathname.includes('..')) {
          throw new Error('Pathname tidak valid.')
        }
        const ext = cleanedName.includes('.') ? cleanedName.split('.').pop()?.toLowerCase() ?? '' : ''
        if (ext && BLOCKED_EXTENSIONS.has(ext)) {
          throw new Error('Ekstensi file ini tidak diizinkan demi keamanan.')
        }
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: MAX_ATTACHMENT_SIZE,
          addRandomSuffix: false,
          tokenPayload: JSON.stringify({
            userId: session.user.id,
            pathname,
            filename: cleanedName,
          }),
        }
      },
      onUploadCompleted: async () => {
        // Attachment row is recorded explicitly by /api/uploads/confirm
      },
    })

    return NextResponse.json(jsonResponse)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal membuat token unggahan.'
    if (message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (message === 'Batas unggahan harian tercapai.') {
      return NextResponse.json({ error: message }, { status: 429 })
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN || /blob.*token|BLOB_READ_WRITE_TOKEN/i.test(message)) {
      return NextResponse.json(
        { error: 'Penyimpanan file belum dikonfigurasi (BLOB_READ_WRITE_TOKEN tidak ditemukan).' },
        { status: 500 },
      )
    }
    console.error('Cuit Cuit client upload token failed', error)
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
