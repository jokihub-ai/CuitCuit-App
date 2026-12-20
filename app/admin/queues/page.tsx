import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { auth } from '@/lib/auth'
import { getAdminOverview, isCurrentUserAdmin } from '@/app/actions/features'
import { AdminQueuesHub } from '@/components/admin-queues-hub'
import { AppRail } from '@/components/app-rail'

export default async function AdminQueuesPage() {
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
            <p className="hc-muted">Halaman ini hanya dapat diakses oleh administrator.</p>
            <Link className="hc-btn-small" href="/">Kembali ke Beranda</Link>
          </div>
        </section>
      </main>
    )
  }

  const overview = await getAdminOverview()
  return <AdminQueuesHub initial={overview} />
}
