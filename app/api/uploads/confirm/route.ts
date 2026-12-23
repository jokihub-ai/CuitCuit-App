import { createHash, randomUUID } from 'node:crypto'
import { head } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import { and, count, eq, gte } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments } from '@/lib/db/schema'
import { isTrustedAppOrigin } from '@/lib/auth-origin'
import { MAX_ATTACHMENT_SIZE, getFileExtension } from '@/lib/attachment-utils'

const ALLOWED_CONTENT_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/heic', 'image/heif',
  'video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/ogg', 'video/3gpp', 'video/x-msvideo',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/mpeg', 'audio/aac', 'audio/flac',
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/csv', 'text/markdown', 'text/xml', 'application/xml', 'application/json',
  'application/zip', 'application/x-rar-compressed', 'application/x-7z-compressed',
  'application/octet-stream',
])

const extensionToMime: Record<string, string> = {
  txt: 'text/plain', log: 'text/plain', csv: 'text/csv', md: 'text/markdown',
  json: 'application/json', xml: 'application/xml',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', rar: 'application/x-rar-compressed', '7z': 'application/x-7z-compressed',
  mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm',
  '3gp': 'video/3gpp', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac',
  pdf: 'application/pdf',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif',
}

const BLOCKED_EXTENSIONS = new Set([
  'html', 'htm', 'xhtml', 'svg', 'svgz', 'js', 'mjs', 'cjs', 'php', 'phtml',
  'asp', 'aspx', 'jsp', 'exe', 'bat', 'cmd', 'sh', 'ps1', 'dll', 'msi', 'jar',
])

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100).replace(/^\.+/, '') || 'file'
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isTrustedAppOrigin(request))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const [usage] = await db
      .select({ total: count() })
      .from(attachments)
      .where(and(eq(attachments.ownerId, session.user.id), gte(attachments.createdAt, since)))
    if ((usage?.total ?? 0) >= 50) {
      return NextResponse.json({ error: 'Batas unggahan harian tercapai.' }, { status: 429 })
    }

    const body = (await request.json()) as {
      pathname?: string
      filename?: string
      contentType?: string
      byteSize?: number
    }
    const pathname = typeof body.pathname === 'string' ? body.pathname.trim() : ''
    const cleanedName = safeFilename(typeof body.filename === 'string' ? body.filename : 'file')

    const owner = createHash('sha256').update(session.user.id).digest('hex')
    if (!pathname.startsWith(`users/${owner}/`) || pathname.includes('..')) {
      return NextResponse.json({ error: 'Pathname lampiran tidak valid.' }, { status: 403 })
    }

    // Verifikasi file benar-benar ada di Vercel Blob & ambil ukuran/tipe asli
    let blobMeta
    try {
      blobMeta = await head(pathname)
    } catch {
      return NextResponse.json({ error: 'Lampiran tidak ditemukan di penyimpanan.' }, { status: 404 })
    }
    const realByteSize = Math.floor(blobMeta.size)
    if (realByteSize < 1 || realByteSize > MAX_ATTACHMENT_SIZE) {
      return NextResponse.json({ error: 'Ukuran file maksimal 50 MB.' }, { status: 400 })
    }

    const blobType = (blobMeta.contentType || '').split(';')[0].trim().toLowerCase()
    const ext = getFileExtension(cleanedName)
    if (ext && BLOCKED_EXTENSIONS.has(ext)) {
      return NextResponse.json({ error: 'Ekstensi file ini tidak diizinkan demi keamanan.' }, { status: 400 })
    }
    let normalizedType =
      blobType === 'application/x-zip-compressed'
        ? 'application/zip'
        : blobType && blobType !== 'application/octet-stream' && ALLOWED_CONTENT_TYPES.has(blobType)
          ? blobType
          : extensionToMime[ext] || 'application/octet-stream'

    if (!ALLOWED_CONTENT_TYPES.has(normalizedType)) {
      normalizedType = 'application/octet-stream'
    }

    const id = randomUUID()
    await db.insert(attachments).values({
      id,
      ownerId: session.user.id,
      pathname,
      filename: cleanedName,
      contentType: normalizedType,
      byteSize: realByteSize,
    })

    return NextResponse.json({ id, filename: cleanedName, contentType: normalizedType, byteSize: realByteSize })
  } catch (error) {
    console.error('Cuit Cuit confirm attachment failed', error)
    return NextResponse.json({ error: 'Gagal menyimpan metadata lampiran.' }, { status: 500 })
  }
}
