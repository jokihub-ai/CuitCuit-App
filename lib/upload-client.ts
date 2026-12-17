export type UploadedAttachment = {
  id: string
  filename: string
  contentType: string
  byteSize: number
}

export async function uploadAttachment(file: File): Promise<UploadedAttachment> {
  const formData = new FormData()
  formData.set('file', file)
  const response = await fetch('/api/uploads', { method: 'POST', body: formData })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.id) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Upload failed')
  }
  return result as UploadedAttachment
}
