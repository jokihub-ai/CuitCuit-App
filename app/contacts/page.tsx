import { redirect } from 'next/navigation'

export default function ContactsPage() {
  redirect('/calls?tab=contacts')
}
