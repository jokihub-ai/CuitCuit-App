import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { CommunityHub } from '@/components/community-hub'
import { getCommunityData } from '@/app/actions/community'
import { auth } from '@/lib/auth'

export default async function CommunityPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const data = await getCommunityData()
  return <CommunityHub user={{ id: session.user.id, name: session.user.name, email: session.user.email.endsWith('@users.halochat.invalid') ? 'Nomor HP terverifikasi' : session.user.email }} initialData={data} />
}
