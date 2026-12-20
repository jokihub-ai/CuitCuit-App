'use client'

import { exportUserBackupData, type BackupPayload } from '@/app/actions/backup'

const DB_NAME = 'halochat_local_backup_db'
const DB_VERSION = 1
const BACKUP_STORE = 'backups'
const META_STORE = 'meta'
const MAX_SNAPSHOTS = 7

export type StoredMediaItem = {
  id: string
  filename: string
  contentType: string
  byteSize: number
  blob: Blob
}

export type LocalBackupRecord = {
  id: string
  createdAt: string
  reason: 'auto_00:00' | 'manual'
  stats: {
    conversations: number
    messages: number
    groups: number
    groupMessages: number
    callLogs: number
    mediaFiles: number
  }
  payload: BackupPayload
  media: StoredMediaItem[]
}

export type LocalBackupMeta = {
  lastAutoBackupDate: string
  autoBackupEnabled: boolean
}

function localDateKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function openBackupDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(BACKUP_STORE)) {
        db.createObjectStore(BACKUP_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka penyimpanan lokal.'))
  })
}

export async function getBackupMeta(): Promise<LocalBackupMeta> {
  if (typeof indexedDB === 'undefined') {
    return { lastAutoBackupDate: '', autoBackupEnabled: true }
  }
  const db = await openBackupDb()
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(META_STORE, 'readonly')
      const req = tx.objectStore(META_STORE).get('settings')
      req.onsuccess = () => {
        const val = req.result?.value as Partial<LocalBackupMeta> | undefined
        resolve({
          lastAutoBackupDate: val?.lastAutoBackupDate ?? '',
          autoBackupEnabled: val?.autoBackupEnabled ?? true,
        })
      }
      req.onerror = () => resolve({ lastAutoBackupDate: '', autoBackupEnabled: true })
    })
  } finally {
    db.close()
  }
}

export async function setBackupMeta(meta: LocalBackupMeta): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openBackupDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readwrite')
      tx.objectStore(META_STORE).put({ key: 'settings', value: meta })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan pengaturan backup lokal.'))
    })
  } finally {
    db.close()
  }
}

export async function listLocalBackups(): Promise<Array<Omit<LocalBackupRecord, 'payload' | 'media'>>> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openBackupDb()
  try {
    const all = await new Promise<LocalBackupRecord[]>((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE, 'readonly')
      const req = tx.objectStore(BACKUP_STORE).getAll()
      req.onsuccess = () => resolve((req.result as LocalBackupRecord[]) ?? [])
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca daftar backup lokal.'))
    })
    return all
      .map(({ id, createdAt, reason, stats }) => ({ id, createdAt, reason, stats }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } finally {
    db.close()
  }
}

export async function deleteLocalBackup(backupId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openBackupDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE, 'readwrite')
      tx.objectStore(BACKUP_STORE).delete(backupId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus backup lokal.'))
    })
  } finally {
    db.close()
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('Gagal mengonversi file.'))
    reader.readAsDataURL(blob)
  })
}

export async function downloadLocalBackup(backupId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openBackupDb()
  try {
    const record = await new Promise<LocalBackupRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE, 'readonly')
      const req = tx.objectStore(BACKUP_STORE).get(backupId)
      req.onsuccess = () => resolve(req.result as LocalBackupRecord | undefined)
      req.onerror = () => reject(req.error ?? new Error('Backup tidak ditemukan.'))
    })
    if (!record) throw new Error('Backup tidak ditemukan di perangkat.')

    const mediaEncoded = await Promise.all(
      record.media.map(async (item) => ({
        id: item.id,
        filename: item.filename,
        contentType: item.contentType,
        byteSize: item.byteSize,
        dataUrl: await blobToBase64(item.blob),
      })),
    )

    const bundle = {
      id: record.id,
      createdAt: record.createdAt,
      reason: record.reason,
      stats: record.stats,
      data: record.payload,
      media: mediaEncoded,
    }

    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cuit-cuit-cadangan-${record.createdAt.slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  } finally {
    db.close()
  }
}

export async function runLocalBackup(reason: 'auto_00:00' | 'manual'): Promise<LocalBackupRecord | null> {
  if (typeof indexedDB === 'undefined') return null
  const payload = await exportUserBackupData()
  if (!payload) return null

  const media: StoredMediaItem[] = []
  for (const att of payload.attachments) {
    try {
      const res = await fetch(`/api/file?id=${encodeURIComponent(att.id)}`, { credentials: 'include' })
      if (!res.ok) continue
      const blob = await res.blob()
      media.push({
        id: att.id,
        filename: att.filename,
        contentType: att.contentType,
        byteSize: blob.size || att.byteSize,
        blob,
      })
    } catch {
      // Skip unreachable media item without blocking full backup
    }
  }

  const record: LocalBackupRecord = {
    id: `bkp_${Date.now()}`,
    createdAt: new Date().toISOString(),
    reason,
    stats: {
      conversations: payload.conversations.length,
      messages: payload.messages.length,
      groups: payload.groups.length,
      groupMessages: payload.groupMessages.length,
      callLogs: payload.callLogs.length,
      mediaFiles: media.length,
    },
    payload,
    media,
  }

  const db = await openBackupDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BACKUP_STORE, 'readwrite')
      tx.objectStore(BACKUP_STORE).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan backup di perangkat.'))
    })

    // Prune older snapshots beyond MAX_SNAPSHOTS
    const all = await listLocalBackups()
    if (all.length > MAX_SNAPSHOTS) {
      const toDelete = all.slice(MAX_SNAPSHOTS)
      for (const old of toDelete) {
        await deleteLocalBackup(old.id)
      }
    }
  } finally {
    db.close()
  }

  const meta = await getBackupMeta()
  if (reason === 'auto_00:00') {
    await setBackupMeta({ ...meta, lastAutoBackupDate: localDateKey() })
  }
  return record
}

export async function runAutoBackupIfDue(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false
  const meta = await getBackupMeta()
  if (!meta.autoBackupEnabled) return false

  const today = localDateKey()
  if (meta.lastAutoBackupDate === today) return false

  // Runs automatically once per day starting at 00:00 local device time
  const result = await runLocalBackup('auto_00:00')
  return Boolean(result)
}
