import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { getSupportContact } from '@/app/actions/support'
import { AppRail } from '@/components/app-rail'
import { SupportContactCard } from '@/components/support-contact-card'

export default async function SupportPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const support = await getSupportContact()

  return (
    <main className="hc-shell">
      <AppRail />
      <section className="hc-main-area">
        <header className="hc-page-header">
          <div>
            <h1>Bantuan & Support</h1>
            <p>Hubungi tim support Cuit Cuit jika Anda mengalami kendala akun, saldo, grup, atau iklan.</p>
          </div>
        </header>
        <SupportContactCard initial={support} />
      </section>
    </main>
  )
}
