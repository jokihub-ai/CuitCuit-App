import { createHash, randomUUID } from 'node:crypto'
import { del, put } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments } from '@/lib/db/schema'
import { and, count, eq, gte } from 'drizzle-orm'
import { isTrustedAppOrigin } from '@/lib/auth-origin'
import { MAX_ATTACHMENT_SIZE, getFileExtension } from '@/lib/attachment-utils'

const acceptedTypes = new Set([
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
  'application/x-rar-compressed',
  'application/x-7z-compressed',
])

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
  '3gp': 'video/3gpp',
  avi: 'video/x-msvideo',
  webm: 'video/webm',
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

function isLikelyText(bytes: Uint8Array) {
  if (bytes.length === 0) return false
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    if (b === 0x00) return false
  }
  return true
}

async function detectedType(file: File): Promise<string | null> {
  const headerBuf = new Uint8Array(await file.slice(0, 512).arrayBuffer())
  const bytes = headerBuf
  const baseFileType = file.type ? file.type.split(';')[0].trim().toLowerCase() : ''
  const ext = getFileExtension(file.name)
  const extMime = extensionToMime[ext] ?? ''

  // Images
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif'
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp'

  // PDF
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return 'application/pdf'

  // Matroska / WebM (audio or video)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    if (ext === 'mkv' || baseFileType === 'video/x-matroska') return 'video/x-matroska'
    if (baseFileType.startsWith('video/') || ext === 'webm' && !baseFileType.startsWith('audio/')) return 'video/webm'
    return 'audio/webm'
  }

  // OGG (audio or video)
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return baseFileType === 'video/ogg' ? 'video/ogg' : 'audio/ogg'
  }

  // ISO BMFF (mp4 / m4a / mov / heic / heif)
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8] || 0, bytes[9] || 0, bytes[10] || 0, bytes[11] || 0).toLowerCase()
    if (['heic', 'heix', 'hevc', 'hevx'].includes(brand) || ext === 'heic' || baseFileType === 'image/heic') return 'image/heic'
    if (['mif1', 'msf1', 'heif'].includes(brand) || ext === 'heif' || baseFileType === 'image/heif') return 'image/heif'
    if (ext === 'mov' || baseFileType === 'video/quicktime') return 'video/quicktime'
    if (ext === 'm4a' || baseFileType.startsWith('audio/')) return 'audio/mp4'
    return 'video/mp4'
  }

  // Audio
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) return 'audio/wav'
  if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) return 'audio/flac'
  if ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    if (ext === 'aac' || baseFileType === 'audio/aac') return 'audio/aac'
    return 'audio/mpeg'
  }

  // ZIP / Office OpenXML (.docx, .xlsx, .pptx)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)) {
    if (['docx', 'xlsx', 'pptx'].includes(ext) && extMime) return extMime
    if (baseFileType === 'application/x-zip-compressed') return 'application/zip'
    if (acceptedTypes.has(baseFileType) && (baseFileType.includes('officedocument') || baseFileType === 'application/zip')) return baseFileType
    return 'application/zip'
  }

  // Legacy MS Office CFB (.doc, .xls, .ppt)
  if (
    bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 && bytes[5] === 0xb1 && bytes[6] === 0x1a && bytes[7] === 0xe1
  ) {
    if (['doc', 'xls', 'ppt'].includes(ext) && extMime) return extMime
    return acceptedTypes.has(baseFileType) ? baseFileType : 'application/msword'
  }

  // RAR
  if (bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) {
    return 'application/x-rar-compressed'
  }

  // 7z
  if (bytes[0] === 0x37 && bytes[1] === 0x7a && bytes[2] === 0xbc && bytes[3] === 0xaf) {
    return 'application/x-7z-compressed'
  }

  // Plain text / CSV / Markdown / JSON / XML
  if (
    (baseFileType.startsWith('text/') || baseFileType === 'application/json' || baseFileType === 'application/xml' || ['txt', 'log', 'csv', 'md', 'json', 'xml'].includes(ext)) &&
    isLikelyText(bytes)
  ) {
    if (extMime && acceptedTypes.has(extMime)) return extMime
    if (acceptedTypes.has(baseFileType)) return baseFileType
    return 'text/plain'
  }

  return null
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isTrustedAppOrigin(request))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const [usage] = await db.select({ total: count() }).from(attachments).where(and(
      eq(attachments.ownerId, session.user.id),
      gte(attachments.createdAt, since),
    ))
    if ((usage?.total ?? 0) >= 50) {
      return NextResponse.json({ error: 'Batas unggahan harian tercapai.' }, { status: 429 })
    }

    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File) || file.size < 1 || file.size > MAX_ATTACHMENT_SIZE) {
      return NextResponse.json({ error: 'Ukuran file maksimal 50 MB.' }, { status: 400 })
    }
    const type = await detectedType(file)
    if (!type || !acceptedTypes.has(type)) {
      return NextResponse.json({ error: 'Format lampiran belum didukung. Gunakan gambar, video, audio, dokumen, file teks, atau arsip.' }, { status: 400 })
    }

    const owner = createHash('sha256').update(session.user.id).digest('hex')
    const cleanedName = safeFilename(file.name)
    const pathname = `users/${owner}/${randomUUID()}-${cleanedName}`
    const blob = await put(pathname, file, {
      access: 'private',
      contentType: type,
      allowOverwrite: false,
    })
    const id = randomUUID()
    try {
      await db.insert(attachments).values({
        id,
        ownerId: session.user.id,
        pathname: blob.pathname,
        filename: cleanedName,
        contentType: type,
        byteSize: file.size,
      })
    } catch (error) {
      await del(blob.pathname).catch(() => undefined)
      throw error
    }
    return NextResponse.json({ id, filename: cleanedName, contentType: type, byteSize: file.size })
  } catch (error) {
    console.error('Cuit Cuit attachment upload failed', error)
    const message = error instanceof Error ? error.message : ''
    if (!process.env.BLOB_READ_WRITE_TOKEN || /blob.*token|BLOB_READ_WRITE_TOKEN/i.test(message)) {
      return NextResponse.json({ error: 'Penyimpanan file belum dikonfigurasi (BLOB_READ_WRITE_TOKEN tidak ditemukan).' }, { status: 500 })
    }
    return NextResponse.json({ error: 'Unggahan gagal. Coba lagi.' }, { status: 500 })
  }
}
