import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getCallHistory } from '@/app/actions/calls'
import { getContacts } from '@/app/actions/features'
import { CallsHub } from '@/components/calls-hub'

export default async function CallsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) redirect('/sign-in')

  const params = searchParams ? await searchParams : undefined
  const initialTab = params?.tab === 'contacts' ? 'contacts' : 'history'

  const [calls, contacts] = await Promise.all([
    getCallHistory(),
    getContacts(),
  ])

  return (
    <CallsHub
      currentUserId={session.user.id}
      initialCalls={calls}
      initialContacts={contacts}
      initialTab={initialTab}
    />
  )
}
