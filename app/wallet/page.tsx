import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getWalletOverview } from '@/app/actions/features'
import { WalletHub } from '@/components/wallet-hub'

export default async function WalletPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const overview = await getWalletOverview()
  return <WalletHub initial={overview} />
}
