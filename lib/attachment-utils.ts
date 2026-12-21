export type AttachmentCategory = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'doc' | 'archive' | 'file'

export const MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024 // 50 MiB

export const ATTACHMENT_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/ogg',
  'video/3gpp',
  'video/x-msvideo',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/wav',
  'audio/mpeg',
  'audio/aac',
  'audio/flac',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'text/xml',
  'application/xml',
  'application/json',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  '.txt',
  '.csv',
  '.md',
  '.json',
  '.xml',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.zip',
  '.rar',
  '.7z',
  '.mov',
  '.mkv',
  '.3gp',
  '.avi',
].join(',')

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.')
  return parts.length > 1 ? parts.pop() || '' : ''
}

export function getAttachmentCategory(contentType: string, filename = ''): AttachmentCategory {
  const type = contentType.toLowerCase()
  const ext = getFileExtension(filename)
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('video/') || ['mp4', 'mov', 'mkv', 'webm', '3gp', 'avi'].includes(ext) && !type.startsWith('audio/')) {
    return type.startsWith('audio/') ? 'audio' : 'video'
  }
  if (type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) return 'audio'
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (
    type.startsWith('text/') ||
    type === 'application/json' ||
    type === 'application/xml' ||
    ['txt', 'csv', 'md', 'json', 'xml', 'log'].includes(ext)
  ) {
    return 'text'
  }
  if (
    type.includes('word') ||
    type.includes('excel') ||
    type.includes('spreadsheet') ||
    type.includes('powerpoint') ||
    type.includes('presentation') ||
    ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)
  ) {
    return 'doc'
  }
  if (
    type.includes('zip') ||
    type.includes('rar') ||
    type.includes('7z') ||
    ['zip', 'rar', '7z'].includes(ext)
  ) {
    return 'archive'
  }
  return 'file'
}

export function getAttachmentLabel(contentType: string, filename: string): string {
  const ext = getFileExtension(filename)
  if (ext) return ext.toUpperCase().slice(0, 6)
  const category = getAttachmentCategory(contentType, filename)
  switch (category) {
    case 'image': return 'GAMBAR'
    case 'video': return 'VIDEO'
    case 'audio': return 'AUDIO'
    case 'pdf': return 'PDF'
    case 'text': return 'TEKS'
    case 'doc': return 'DOKUMEN'
    case 'archive': return 'ARSIP'
    default: return 'FILE'
  }
}
