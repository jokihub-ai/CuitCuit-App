import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getUserSettings } from '@/app/actions/features'
import { SettingsHub } from '@/components/settings-hub'

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const settings = await getUserSettings()
  return <SettingsHub initial={settings} />
}
