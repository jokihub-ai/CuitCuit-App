import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { auth } from '@/lib/auth'
import { getAdminOverview, isCurrentUserAdmin } from '@/app/actions/features'
import { getExtendedAdminRates } from '@/app/actions/upgrades'
import { AdminHub } from '@/components/admin-hub'
import { AppRail } from '@/components/app-rail'

export default async function AdminPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')
  const isAdmin = await isCurrentUserAdmin()

  if (!isAdmin) {
    return (
      <main className="hc-shell">
        <AppRail />
        <section className="hc-main-area">
          <div className="hc-card">
            <h1>Akses Khusus Admin</h1>
            <p className="hc-muted">
              Tambahkan email akun Anda ({session.user.email}) ke environment variable <code>ADMIN_EMAILS</code> di Vercel untuk membuka panel admin.
            </p>
            <Link className="hc-btn-small" href="/">Kembali ke Beranda</Link>
          </div>
        </section>
      </main>
    )
  }

  const [overview, extRates] = await Promise.all([getAdminOverview(), getExtendedAdminRates()])
  return <AdminHub initial={overview} initialExtRates={extRates} />
}
