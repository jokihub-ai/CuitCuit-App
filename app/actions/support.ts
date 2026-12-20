'use server'

import { headers } from 'next/headers'
import { eq, inArray } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { appSettings } from '@/lib/db/schema'

export type SupportContactInfo = {
  email: string
  phone: string
  hours: string
  note: string
}

const KEYS = [
  'support_email',
  'support_phone',
  'support_hours',
  'support_note',
] as const

function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  const admins = getAdminEmails()
  if (!admins.includes(session.user.email.toLowerCase())) {
    throw new Error('Akses khusus admin')
  }
  return session.user
}

export async function getSupportContact(): Promise<SupportContactInfo> {
  await ensureFeatureTables()
  const rows = await db
    .select({ key: appSettings.key, value: appSettings.value })
    .from(appSettings)
    .where(inArray(appSettings.key, [...KEYS]))

  const map = new Map(rows.map((r) => [r.key, r.value]))
  return {
    email: (map.get('support_email') ?? '').trim(),
    phone: (map.get('support_phone') ?? '').trim(),
    hours: (map.get('support_hours') ?? '').trim(),
    note: (map.get('support_note') ?? '').trim(),
  }
}

export async function updateSupportContact(input: SupportContactInfo): Promise<SupportContactInfo> {
  await requireAdmin()
  await ensureFeatureTables()

  const cleaned: SupportContactInfo = {
    email: (input.email ?? '').trim().slice(0, 120),
    phone: (input.phone ?? '').trim().slice(0, 40),
    hours: (input.hours ?? '').trim().slice(0, 120),
    note: (input.note ?? '').trim().slice(0, 500),
  }

  const pairs: Array<readonly [string, string]> = [
    ['support_email', cleaned.email],
    ['support_phone', cleaned.phone],
    ['support_hours', cleaned.hours],
    ['support_note', cleaned.note],
  ]

  for (const [key, value] of pairs) {
    await db
      .insert(appSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      })
  }

  return cleaned
}
