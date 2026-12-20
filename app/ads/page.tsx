import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getAdCost, getCurrentWalletBalance, getMyAds } from '@/app/actions/features'
import { AdsHub } from '@/components/ads-hub'

export default async function AdsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [ads, adCost, balance] = await Promise.all([
    getMyAds(),
    getAdCost(),
    getCurrentWalletBalance(),
  ])
  return <AdsHub initialAds={ads} initialAdCost={adCost} initialBalance={balance} />
}
