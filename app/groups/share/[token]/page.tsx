import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getGroupByShareToken } from '@/app/actions/groups'
import { GroupShareView } from '@/components/group-share-view'

export default async function SharedGroupPage({ params }: { params: Promise<{ token: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const { token } = await params
  const group = await getGroupByShareToken(token)
  if (!group) notFound()
  return <GroupShareView group={group} />
}
