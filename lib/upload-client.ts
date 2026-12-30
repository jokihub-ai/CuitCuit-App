export type UploadedAttachment = {
  id: string
  filename: string
  contentType: string
  byteSize: number
}

async function uploadToLocalServer(file: File): Promise<UploadedAttachment> {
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
      throw new Error('Ukuran file terlalu besar untuk server. Maksimal 50 MB.')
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
  return uploadToLocalServer(file)
}
