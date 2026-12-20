import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getWalletOverview } from '@/app/actions/features'
import { getBankAccounts, getCommissionEligibility } from '@/app/actions/upgrades'
import { WalletHub } from '@/components/wallet-hub'

export default async function WalletPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [overview, eligibility, bankAccounts] = await Promise.all([
    getWalletOverview(),
    getCommissionEligibility(),
    getBankAccounts(),
  ])
  return (
    <WalletHub
      initial={overview}
      initialEligibility={eligibility}
      initialBanks={bankAccounts}
      userId={session.user.id}
      userName={session.user.name}
    />
  )
}
