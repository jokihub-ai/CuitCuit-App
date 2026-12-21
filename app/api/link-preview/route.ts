import { NextRequest, NextResponse } from 'next/server'

export type LinkPreviewData = {
  url: string
  domain: string
  title: string
  description: string
  image: string | null
}

const cache = new Map<string, { data: LinkPreviewData; expiresAt: number }>()
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour

function isPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  if (lower === 'localhost' || lower.endsWith('.local') || lower === '::1') return true
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 192 && b === 168) return true
    if (a === 172 && b >= 16 && b <= 31) return true
  }
  return false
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
  const rawUrl = request.nextUrl.searchParams.get('url')?.trim() ?? ''
  if (!rawUrl) return NextResponse.json({ error: 'Missing url' }, { status: 400 })

  let parsed: URL
  try {
    parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`)
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 })
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return NextResponse.json({ error: 'Unsupported protocol' }, { status: 400 })
  }
  if (isPrivateHost(parsed.hostname)) {
    return NextResponse.json({ error: 'Forbidden host' }, { status: 403 })
  }

  const normalizedUrl = parsed.toString()
  const cached = cache.get(normalizedUrl)
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data, {
      headers: { 'Cache-Control': 'public, max-age=3600' },
    })
  }

  const domain = parsed.hostname.replace(/^www\./, '')
  const fallback: LinkPreviewData = {
    url: normalizedUrl,
    domain,
    title: domain,
    description: normalizedUrl,
    image: null,
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)
    const res = await fetch(normalizedUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CuitCuitBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    })
    clearTimeout(timeout)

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
        image = new URL(image, normalizedUrl).toString()
        if (!image.startsWith('http://') && !image.startsWith('https://')) image = null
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
    cache.set(normalizedUrl, { data, expiresAt: Date.now() + CACHE_TTL_MS })
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'public, max-age=3600' },
    })
  } catch {
    return NextResponse.json(fallback)
  }
}
