import { upload } from '@vercel/blob/client'

export type UploadedAttachment = {
  id: string
  filename: string
  contentType: string
  byteSize: number
}

const DIRECT_UPLOAD_THRESHOLD = 3.5 * 1024 * 1024 // 3.5 MB (Vercel serverless body limit is ~4.5 MB)
const SERVER_FALLBACK_LIMIT = 4 * 1024 * 1024 // 4 MB

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100).replace(/^\.+/, '') || 'file'
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function uploadDirectToBlob(file: File): Promise<UploadedAttachment> {
  const prefixRes = await fetch('/api/uploads/client-token', {
    method: 'GET',
    credentials: 'include',
  })
  const prefixData = await prefixRes.json().catch(() => null)
  if (!prefixRes.ok || typeof prefixData?.prefix !== 'string') {
    throw new Error(
      typeof prefixData?.error === 'string'
        ? prefixData.error
        : prefixRes.status === 401
          ? 'Sesi masuk berakhir. Silakan muat ulang halaman dan masuk kembali.'
          : 'Gagal menyiapkan unggahan file.',
    )
  }

  const cleanedName = safeFilename(file.name)
  const pathname = `${prefixData.prefix}${makeUuid()}-${cleanedName}`

  const blob = await upload(pathname, file, {
    access: 'private',
    handleUploadUrl: '/api/uploads/client-token',
    contentType: file.type || undefined,
  })

  const confirmRes = await fetch('/api/uploads/confirm', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pathname: blob.pathname,
      filename: cleanedName,
      contentType: file.type || blob.contentType || 'application/octet-stream',
      byteSize: file.size,
    }),
  })
  const confirmData = await confirmRes.json().catch(() => null)
  if (!confirmRes.ok || !confirmData?.id) {
    throw new Error(
      typeof confirmData?.error === 'string' ? confirmData.error : 'Gagal menyimpan data lampiran.',
    )
  }
  return confirmData as UploadedAttachment
}

async function uploadViaServer(file: File): Promise<UploadedAttachment> {
  const formData = new FormData()
  formData.set('file', file)
  const response = await fetch('/api/uploads', {
    method: 'POST',
    body: formData,
    credentials: 'include',
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.id) {
    if (typeof result?.error === 'string' && result.error.trim()) {
      throw new Error(result.error)
    }
    if (response.status === 413) {
      throw new Error('Ukuran file terlalu besar untuk server. Gunakan koneksi stabil dan coba ulangi.')
    }
    if (response.status === 401) {
      throw new Error('Sesi masuk berakhir. Silakan muat ulang halaman dan masuk kembali.')
    }
    if (response.status === 403) {
      throw new Error('Permintaan unggahan ditolak oleh server (origin tidak diizinkan).')
    }
    if (response.status === 429) {
      throw new Error('Batas unggahan harian tercapai.')
    }
    throw new Error(`Unggahan gagal (${response.status}). Coba lagi.`)
  }
  return result as UploadedAttachment
}

export async function uploadAttachment(file: File): Promise<UploadedAttachment> {
  const isVideoOrLarge = file.size > DIRECT_UPLOAD_THRESHOLD || file.type.startsWith('video/')
  if (isVideoOrLarge) {
    try {
      return await uploadDirectToBlob(file)
    } catch (directErr) {
      if (file.size <= SERVER_FALLBACK_LIMIT) {
        return await uploadViaServer(file)
      }
      throw directErr instanceof Error
        ? directErr
        : new Error('Unggahan video/file besar gagal. Periksa koneksi dan coba lagi.')
    }
  }

  try {
    return await uploadViaServer(file)
  } catch (serverErr) {
    // Fallback to direct Blob upload if serverless upload fails
    try {
      return await uploadDirectToBlob(file)
    } catch {
      throw serverErr instanceof Error ? serverErr : new Error('Unggahan gagal. Coba lagi.')
    }
  }
}
