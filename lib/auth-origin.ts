import 'server-only'
import { auth } from '@/lib/auth'

function matchesTrustedPattern(origin: string, pattern: string): boolean {
  if (origin === pattern) return true
  if (pattern.includes('*')) {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^./]+')
    return new RegExp(`^${escaped}$`, 'i').test(origin)
  }
  return false
}

export async function isTrustedAppOrigin(request: Request): Promise<boolean> {
  const origin = request.headers.get('origin')
  if (!origin || origin === 'null') {
    // Allow same-origin requests when browser omits Origin header
    return !origin
  }

  let originUrl: URL
  try {
    originUrl = new URL(origin)
  } catch {
    return false
  }

  // Always allow exact same-host requests (handles custom domains, preview & prod aliases)
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = (forwardedHost || request.headers.get('host') || '').trim()
  if (host && originUrl.host.toLowerCase() === host.toLowerCase()) {
    return true
  }

  const context = await auth.$context
  return context.trustedOrigins.some((pattern) => matchesTrustedPattern(origin, pattern))
}
