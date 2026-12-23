import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'

export type LinkPreviewData = {
  url: string
  domain: string
  title: string
  description: string
  image: string | null
}

const cache = new Map<string, { data: LinkPreviewData; expiresAt: number }>()
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour
const MAX_CACHE_ENTRIES = 200
const MAX_REDIRECTS = 3

function isPrivateIp(ip: string): boolean {
  const version = isIP(ip)
  if (version === 4) {
    const parts = ip.split('.').map(Number)
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
    const [a, b] = parts
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
    if (a === 169 && b === 254) return true // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a >= 224) return true // Multicast & reserved
    return false
  }
  if (version === 6) {
    const normalized = ip.toLowerCase()
    if (normalized === '::1' || normalized === '::') return true
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true // ULA
    if (normalized.startsWith('fe80') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) return true // Link-local
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIp(normalized.slice(7))
    }
    return false
  }
  return true
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!lower) return true
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true
  }
  if (isIP(lower) !== 0) {
    return isPrivateIp(lower)
  }
  // Block pure numeric/hex/octal IPv4 encodings
  if (/^(0x[0-9a-f]+|\d+)$/i.test(lower)) return true
  return false
}

async function validatePublicUrl(urlObj: URL): Promise<boolean> {
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') return false
  const hostname = urlObj.hostname.replace(/^\[|\]$/g, '')
  if (isBlockedHostname(hostname)) return false
  if (isIP(hostname) !== 0) return !isPrivateIp(hostname)
  try {
    const records = await lookup(hostname, { all: true })
    if (records.length === 0) return false
    return records.every((rec) => !isPrivateIp(rec.address))
  } catch {
    return false
  }
}

function setCache(key: string, data: LinkPreviewData) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value
    if (firstKey !== undefined) cache.delete(firstKey)
  }
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS })
}

function decodeHtml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function extractMeta(html: string, keys: string[]): string {
  for (const key of keys) {
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'),
    ]
    for (const re of patterns) {
      const m = html.match(re)
      if (m?.[1]) return decodeHtml(m[1])
    }
  }
  return ''
}

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const rawUrl = request.nextUrl.searchParams.get('url')?.trim() ?? ''
  if (!rawUrl || rawUrl.length > 2048) {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 })
  }

  let currentUrl: URL
  try {
    currentUrl = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`)
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 })
  }

  if (!(await validatePublicUrl(currentUrl))) {
    return NextResponse.json({ error: 'Forbidden host' }, { status: 403 })
  }

  const normalizedUrl = currentUrl.toString()
  const cached = cache.get(normalizedUrl)
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data, {
      headers: { 'Cache-Control': 'private, max-age=3600' },
    })
  }

  const domain = currentUrl.hostname.replace(/^www\./, '')
  const fallback: LinkPreviewData = {
    url: normalizedUrl,
    domain,
    title: domain,
    description: normalizedUrl,
    image: null,
  }

  try {
    let res: Response | null = null
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await validatePublicUrl(currentUrl))) {
        return NextResponse.json({ error: 'Forbidden redirect target' }, { status: 403 })
      }
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 4000)
      try {
        res = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; CuitCuitBot/1.0)',
            Accept: 'text/html,application/xhtml+xml',
          },
        })
      } finally {
        clearTimeout(timeout)
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        if (!location || hop === MAX_REDIRECTS) {
          return NextResponse.json(fallback)
        }
        currentUrl = new URL(location, currentUrl)
        continue
      }
      break
    }

    if (!res) return NextResponse.json(fallback)
    const contentType = res.headers.get('content-type') || ''
    if (!res.ok || !contentType.includes('text/html')) {
      return NextResponse.json(fallback)
    }

    const html = (await res.text()).slice(0, 120000)
    const ogTitle = extractMeta(html, ['og:title', 'twitter:title'])
    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
    const title = ogTitle || (titleTag ? decodeHtml(titleTag) : domain)
    const description = extractMeta(html, ['og:description', 'twitter:description', 'description'])
    let image = extractMeta(html, ['og:image', 'twitter:image']) || null
    if (image) {
      try {
        const imgUrl = new URL(image, currentUrl)
        if (imgUrl.protocol === 'http:' || imgUrl.protocol === 'https:') {
          image = imgUrl.toString()
        } else {
          image = null
        }
      } catch {
        image = null
      }
    }

    const data: LinkPreviewData = {
      url: normalizedUrl,
      domain,
      title: title.slice(0, 140),
      description: description.slice(0, 220),
      image,
    }
    setCache(normalizedUrl, data)
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'private, max-age=3600' },
    })
  } catch {
    return NextResponse.json(fallback)
  }
}
