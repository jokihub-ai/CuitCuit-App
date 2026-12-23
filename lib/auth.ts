import { betterAuth } from 'better-auth'
import { pool } from '@/lib/db'
import {
  buildResetPasswordEmailContent,
  buildVerificationEmailContent,
  sendTransactionalEmail,
} from '@/lib/mailer'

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

const googleClientId = (process.env.GOOGLE_CLIENT_ID ?? '').trim()
const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET ?? '').trim()
const authSecret = (process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || '').trim() || undefined

export const auth = betterAuth({
  database: pool,
  secret: authSecret,
  baseURL: resolvedBaseURL,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
    requireEmailVerification: true,
    async sendResetPassword({ user, url }) {
      const content = buildResetPasswordEmailContent({ name: user.name, url })
      await sendTransactionalEmail({
        to: user.email,
        subject: content.subject,
        html: content.html,
        text: content.text,
      })
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      const content = buildVerificationEmailContent({ name: user.name, url })
      await sendTransactionalEmail({
        to: user.email,
        subject: content.subject,
        html: content.html,
        text: content.text,
      })
    },
  },
  socialProviders: {
    google: {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      prompt: 'select_account',
    },
  },
  account: {
    accountLinking: {
      enabled: true,
      disableImplicitLinking: false,
      trustedProviders: ['google', 'email-password'],
      updateUserInfoOnLink: true,
      allowDifferentEmails: false,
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
