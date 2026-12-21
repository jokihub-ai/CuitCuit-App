import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { CommunityHub } from '@/components/community-hub'
import { getCommunityData } from '@/app/actions/community'
import { getUserAvatar, recordPageView } from '@/app/actions/upgrades'
import { auth } from '@/lib/auth'

export default async function CommunityDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const [{ slug }, data, avatar] = await Promise.all([params, getCommunityData(), getUserAvatar()])
  const page = data.pages.find((p) => p.slug.toLowerCase() === decodeURIComponent(slug).toLowerCase())
  if (!page) notFound()
  await recordPageView(page.id)
  return <CommunityHub user={{ id: session.user.id, name: session.user.name, email: session.user.email.endsWith('@users.halochat.invalid') ? 'Nomor HP terverifikasi' : session.user.email, image: avatar || session.user.image || null }} initialData={data} focusedSlug={page.slug} />
}
