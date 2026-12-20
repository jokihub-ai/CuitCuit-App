'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  ContactRound, Globe2, Inbox, LifeBuoy, LogOut, Megaphone, MessageCircle,
  Settings, ShieldCheck, Users, Wallet,
} from 'lucide-react'
import { isCurrentUserAdmin } from '@/app/actions/features'
import { authClient } from '@/lib/auth-client'

const NAV_ITEMS = [
  { href: '/', label: 'Pesan', icon: MessageCircle, match: (p: string) => p === '/' },
  { href: '/groups', label: 'Grup', icon: Users, match: (p: string) => p.startsWith('/groups') },
  { href: '/community', label: 'Halaman & Fans Page', icon: Globe2, match: (p: string) => p.startsWith('/community') },
  { href: '/contacts', label: 'Kontak', icon: ContactRound, match: (p: string) => p.startsWith('/contacts') },
  { href: '/wallet', label: 'Dompet & Komisi', icon: Wallet, match: (p: string) => p.startsWith('/wallet') },
  { href: '/ads', label: 'Iklan Teks', icon: Megaphone, match: (p: string) => p.startsWith('/ads') },
  { href: '/support', label: 'Kontak Support', icon: LifeBuoy, match: (p: string) => p.startsWith('/support') },
  { href: '/settings', label: 'Pengaturan', icon: Settings, match: (p: string) => p.startsWith('/settings') },
  { href: '/admin/queues', label: 'Antrean & Iklan', icon: Inbox, match: (p: string) => p.startsWith('/admin/queues'), adminOnly: true },
  { href: '/admin', label: 'Admin', icon: ShieldCheck, match: (p: string) => p === '/admin', adminOnly: true },
]

export function AppRail() {
  const pathname = usePathname()
  const router = useRouter()
  const { data: isAdmin = false } = useSWR(
    'is-current-user-admin',
    () => isCurrentUserAdmin(),
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  )

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin)

  async function handleSignOut() {
    await authClient.signOut()
    router.push('/sign-in')
    router.refresh()
  }

  return (
    <aside className="app-rail" aria-label="Navigasi utama">
      <Link className="rail-brand" href="/" aria-label="Cuit Cuit beranda" style={{ background: '#ffffff', overflow: 'hidden', padding: 3 }}>
        <img src="/celoteh-logo.png" alt="Cuit Cuit" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </Link>
      <div className="rail-actions">
        {visibleItems.map((item) => {
          const active = item.match(pathname)
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              className={`rail-button ${active ? 'rail-active' : ''}`}
              href={item.href}
              title={item.label}
              aria-label={item.label}
            >
              <Icon size={18} />
              {active && <span className="rail-indicator" />}
            </Link>
          )
        })}
      </div>
      <div className="rail-bottom">
        <button className="rail-button" title="Keluar" aria-label="Keluar" onClick={() => void handleSignOut()}>
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  )
}
