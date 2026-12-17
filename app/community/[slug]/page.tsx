import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { CommunityHub } from '@/components/community-hub'
import { getCommunityData } from '@/app/actions/community'
import { auth } from '@/lib/auth'

export default async function CommunityDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [{ slug }, data] = await Promise.all([params, getCommunityData()])
  if (!data.pages.some((page) => page.slug === slug)) notFound()
  return <CommunityHub user={{ id: session.user.id, name: session.user.name, email: session.user.email.endsWith('@users.halochat.invalid') ? 'Nomor HP terverifikasi' : session.user.email }} initialData={data} focusedSlug={slug} />
}
