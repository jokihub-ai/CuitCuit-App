import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getContacts } from '@/app/actions/features'
import { ContactsHub } from '@/components/contacts-hub'

export default async function ContactsPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const contacts = await getContacts()
  return <ContactsHub initialContacts={contacts} />
}
