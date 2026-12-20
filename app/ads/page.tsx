import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getMyAds } from '@/app/actions/features'
import { AdsHub } from '@/components/ads-hub'

export default async function AdsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const ads = await getMyAds()
  return <AdsHub initialAds={ads} />
}
