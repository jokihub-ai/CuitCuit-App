import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getPageByShareToken } from '@/app/actions/community'
import { recordPageView } from '@/app/actions/upgrades'
import { PageShareView } from '@/components/page-share-view'

export default async function SharedCommunityPage({ params }: { params: Promise<{ token: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const { token } = await params
  const data = await getPageByShareToken(token)
  if (!data) notFound()
  await recordPageView(data.page.id)
  return <PageShareView data={data} currentUserId={session.user.id} />
}
