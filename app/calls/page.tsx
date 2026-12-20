import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getCallHistory } from '@/app/actions/calls'
import { getContacts } from '@/app/actions/features'
import { CallsHub } from '@/components/calls-hub'

export default async function CallsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) redirect('/sign-in')

  const [calls, contacts] = await Promise.all([
    getCallHistory(),
    getContacts(),
  ])

  return (
    <CallsHub
      currentUserId={session.user.id}
      initialCalls={calls}
      initialContacts={contacts}
    />
  )
}
