import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

const DEFAULT_UPLOAD_DIR = path.join(process.cwd(), 'uploads')

export function getLocalUploadRoot(): string {
  const configured = process.env.LOCAL_UPLOAD_DIR?.trim()
  return configured ? path.resolve(configured) : DEFAULT_UPLOAD_DIR
}

export function resolveSafeLocalPath(pathname: string): string {
  const root = getLocalUploadRoot()
  const normalized = pathname.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) {
    throw new Error('Pathname file lokal tidak valid.')
  }
  const fullPath = path.resolve(root, normalized)
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`
  if (fullPath !== root && !fullPath.startsWith(rootWithSep)) {
    throw new Error('Akses path di luar direktori penyimpanan lokal ditolak.')
  }
  return fullPath
}

export async function saveLocalFile(
  pathname: string,
  source: ReadableStream<Uint8Array> | Uint8Array | Buffer,
): Promise<{ fullPath: string; byteSize: number }> {
  const fullPath = resolveSafeLocalPath(pathname)
  await fs.promises.mkdir(path.dirname(fullPath), { recursive: true })

  if (source instanceof Uint8Array || Buffer.isBuffer(source)) {
    await fs.promises.writeFile(fullPath, source)
    return { fullPath, byteSize: source.byteLength }
  }

  const nodeReadable = Readable.fromWeb(source as import('node:stream/web').ReadableStream<Uint8Array>)
  const writeStream = fs.createWriteStream(fullPath, { flags: 'wx' })
  try {
    await pipeline(nodeReadable, writeStream)
  } catch (err) {
    await fs.promises.unlink(fullPath).catch(() => undefined)
    throw err
  }
  const stat = await fs.promises.stat(fullPath)
  return { fullPath, byteSize: stat.size }
}

export async function statLocalFile(pathname: string): Promise<{
  fullPath: string
  size: number
  mtimeMs: number
  etag: string
} | null> {
  try {
    const fullPath = resolveSafeLocalPath(pathname)
    const stat = await fs.promises.stat(fullPath)
    if (!stat.isFile()) return null
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`
    return { fullPath, size: stat.size, mtimeMs: stat.mtimeMs, etag }
  } catch {
    return null
  }
}

export function createLocalReadStream(
  fullPath: string,
  range?: { start: number; end: number },
): ReadableStream<Uint8Array> {
  const nodeStream = range
    ? fs.createReadStream(fullPath, { start: range.start, end: range.end })
    : fs.createReadStream(fullPath)
  return Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>
}

export async function deleteLocalFile(pathname: string): Promise<void> {
  try {
    const fullPath = resolveSafeLocalPath(pathname)
    await fs.promises.unlink(fullPath)
  } catch {
    // Abaikan jika file sudah tidak ada
  }
}
