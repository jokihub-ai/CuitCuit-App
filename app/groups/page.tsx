import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { GroupsHub } from '@/components/groups-hub'
import { getGroups } from '@/app/actions/groups'
import { auth } from '@/lib/auth'

export default async function GroupsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const groups = await getGroups()
  return <GroupsHub user={{ id: session.user.id, name: session.user.name, email: session.user.email.endsWith('@users.halochat.invalid') ? 'Nomor HP terverifikasi' : session.user.email }} initialGroups={groups} />
}
