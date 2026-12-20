import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getMyGroupsForManage } from '@/app/actions/upgrades'
import { GroupManageHub } from '@/components/group-manage-hub'

export default async function GroupManagePage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const groups = await getMyGroupsForManage()
  return <GroupManageHub initialGroups={groups} />
}
