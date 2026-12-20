import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getMyPagesForManage } from '@/app/actions/upgrades'
import { PageManageHub } from '@/components/page-manage-hub'

export default async function PageManagePage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const pages = await getMyPagesForManage()
  return <PageManageHub initialPages={pages} />
}
