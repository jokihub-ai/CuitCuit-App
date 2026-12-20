import { createHash, randomUUID } from 'node:crypto'
import { del, put } from '@vercel/blob'
import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments } from '@/lib/db/schema'
import { and, count, eq, gte } from 'drizzle-orm'
import { isTrustedAppOrigin } from '@/lib/auth-origin'

const maxFileSize = 4 * 1024 * 1024
const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg'])

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100).replace(/^\.+/, '') || 'file'
}

async function detectedType(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return 'application/pdf'
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm'
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'audio/ogg'
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'audio/mp4'
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) return 'audio/wav'
  if ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg'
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
    if ((usage?.total ?? 0) >= 25) {
      return NextResponse.json({ error: 'Batas unggahan harian tercapai.' }, { status: 429 })
    }

    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File) || file.size < 1 || file.size > maxFileSize) {
      return NextResponse.json({ error: 'Pilih gambar atau PDF berukuran maksimal 4 MiB.' }, { status: 400 })
    }
    const type = await detectedType(file)
    const baseFileType = file.type ? file.type.split(';')[0].trim().toLowerCase() : ''
    if (!type || !acceptedTypes.has(type) || (baseFileType && baseFileType !== type && !baseFileType.startsWith('audio/'))) {
      return NextResponse.json({ error: 'Format lampiran tidak didukung.' }, { status: 400 })
    }

    const owner = createHash('sha256').update(session.user.id).digest('hex')
    const pathname = `users/${owner}/${randomUUID()}-${safeFilename(file.name)}`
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
        filename: safeFilename(file.name),
        contentType: type,
        byteSize: file.size,
      })
    } catch (error) {
      await del(blob.pathname).catch(() => undefined)
      throw error
    }
    return NextResponse.json({ id, filename: safeFilename(file.name), contentType: type, byteSize: file.size })
  } catch (error) {
    console.error('Cuit Cuit attachment upload failed', error)
    return NextResponse.json({ error: 'Unggahan gagal. Coba lagi.' }, { status: 500 })
  }
}
