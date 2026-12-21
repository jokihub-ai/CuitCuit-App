import { createHash, randomUUID } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments } from '@/lib/db/schema'
import { isTrustedAppOrigin } from '@/lib/auth-origin'
import { MAX_ATTACHMENT_SIZE, getFileExtension } from '@/lib/attachment-utils'

const extensionToMime: Record<string, string> = {
  txt: 'text/plain',
  log: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  json: 'application/json',
  xml: 'application/xml',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  rar: 'application/x-rar-compressed',
  '7z': 'application/x-7z-compressed',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  flac: 'audio/flac',
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  heif: 'image/heif',
}

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100).replace(/^\.+/, '') || 'file'
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isTrustedAppOrigin(request))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const body = (await request.json()) as {
      pathname?: string
      filename?: string
      contentType?: string
      byteSize?: number
    }
    const pathname = typeof body.pathname === 'string' ? body.pathname.trim() : ''
    const cleanedName = safeFilename(typeof body.filename === 'string' ? body.filename : 'file')
    const byteSize = typeof body.byteSize === 'number' && Number.isFinite(body.byteSize) ? Math.floor(body.byteSize) : 0

    const owner = createHash('sha256').update(session.user.id).digest('hex')
    if (!pathname.startsWith(`users/${owner}/`)) {
      return NextResponse.json({ error: 'Pathname lampiran tidak valid.' }, { status: 403 })
    }
    if (byteSize < 1 || byteSize > MAX_ATTACHMENT_SIZE) {
      return NextResponse.json({ error: 'Ukuran file maksimal 50 MB.' }, { status: 400 })
    }

    const rawType = typeof body.contentType === 'string' ? body.contentType.split(';')[0].trim().toLowerCase() : ''
    const ext = getFileExtension(cleanedName)
    const normalizedType =
      rawType === 'application/x-zip-compressed'
        ? 'application/zip'
        : rawType && rawType !== 'application/octet-stream'
          ? rawType
          : extensionToMime[ext] || 'application/octet-stream'

    const id = randomUUID()
    await db.insert(attachments).values({
      id,
      ownerId: session.user.id,
      pathname,
      filename: cleanedName,
      contentType: normalizedType,
      byteSize,
    })

    return NextResponse.json({ id, filename: cleanedName, contentType: normalizedType, byteSize })
  } catch (error) {
    console.error('Cuit Cuit confirm attachment failed', error)
    return NextResponse.json({ error: 'Gagal menyimpan metadata lampiran.' }, { status: 500 })
  }
}
