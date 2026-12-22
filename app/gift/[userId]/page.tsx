import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getPublicProfile } from '@/app/actions/features'
import { getMyCoinOverview } from '@/app/actions/coins'
import { QrGiftPage } from '@/components/qr-gift-page'

export default async function GiftUserPage({ params }: { params: Promise<{ userId: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const { userId } = await params
  const [profile, coinOverview] = await Promise.all([
    getPublicProfile(decodeURIComponent(userId)),
    getMyCoinOverview(),
  ])
  if (!profile) notFound()
  return (
    <QrGiftPage
      recipient={{
        id: profile.id,
        name: profile.name,
        image: profile.image,
        about: profile.about,
      }}
      currentUserId={session.user.id}
      initialCoinBalance={coinOverview.coinBalance}
      minGiftCoins={coinOverview.minGiftCoins}
    />
  )
}
