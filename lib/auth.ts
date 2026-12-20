import { betterAuth } from 'better-auth'
import { pool } from '@/lib/db'

function normalizeOrigin(raw?: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  return `https://${trimmed}`
}

function expandWithWww(origin: string): string[] {
  try {
    const url = new URL(origin)
    const list = [url.origin]
    if (url.hostname.startsWith('www.')) {
      list.push(`${url.protocol}//${url.hostname.slice(4)}${url.port ? `:${url.port}` : ''}`)
    } else if (!url.hostname.includes('localhost') && !url.hostname.endsWith('.vercel.app')) {
      list.push(`${url.protocol}//www.${url.hostname}${url.port ? `:${url.port}` : ''}`)
    }
    return list
  } catch {
    return [origin]
  }
}

const resolvedBaseURL =
  normalizeOrigin(process.env.BETTER_AUTH_URL) ??
  normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL) ??
  normalizeOrigin(process.env.APP_URL) ??
  normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
  normalizeOrigin(process.env.VERCEL_URL) ??
  normalizeOrigin(process.env.V0_RUNTIME_URL) ??
  undefined

const envOriginCandidates = [
  process.env.BETTER_AUTH_URL,
  process.env.NEXT_PUBLIC_APP_URL,
  process.env.APP_URL,
  process.env.VERCEL_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(',') ?? []),
  ...(process.env.NODE_ENV === 'development'
    ? [
        'http://localhost:3000',
        process.env.V0_RUNTIME_URL,
        process.env.V0_DEV_APP_URL,
        process.env.V0_BUILD_URL,
        process.env.V0_SANDBOX_URL,
      ]
    : []),
]

const trustedOriginsSet = new Set<string>(['https://*.vercel.app'])
for (const raw of envOriginCandidates) {
  const normalized = normalizeOrigin(raw)
  if (!normalized) continue
  for (const item of expandWithWww(normalized)) {
    trustedOriginsSet.add(item)
  }
}

export const auth = betterAuth({
  database: pool,
  baseURL: resolvedBaseURL,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    },
  },
  trustedOrigins: Array.from(trustedOriginsSet),
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  ...(process.env.NODE_ENV === 'development'
    ? {
        advanced: {
          defaultCookieAttributes: {
            sameSite: 'none' as const,
            secure: true,
          },
        },
      }
    : {}),
})
