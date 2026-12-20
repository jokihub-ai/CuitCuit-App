import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { HaloChat } from '@/components/halo-chat'
import { getInboxData } from '@/app/actions/chat'
import { auth } from '@/lib/auth'

export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const conversations = await getInboxData()
  return <HaloChat user={{ id: session.user.id, name: session.user.name, email: session.user.email.endsWith('@users.halochat.invalid') ? 'Nomor HP terverifikasi' : session.user.email }} initialConversations={conversations} />
}
