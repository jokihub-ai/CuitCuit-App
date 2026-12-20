import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getUserSettings } from '@/app/actions/features'
import { getUserAvatar } from '@/app/actions/upgrades'
import { SettingsHub } from '@/components/settings-hub'

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [settings, avatar] = await Promise.all([getUserSettings(), getUserAvatar()])
  return <SettingsHub initial={settings} initialAvatar={avatar} />
}
