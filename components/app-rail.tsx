'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  Globe2, Inbox, LifeBuoy, LogOut, Megaphone, Menu, MessageCircle,
  Phone, Settings, ShieldCheck, Users, Wallet, X,
} from 'lucide-react'
import { isCurrentUserAdmin } from '@/app/actions/features'
import { authClient } from '@/lib/auth-client'

const NAV_ITEMS = [
  { href: '/', label: 'Pesan', shortLabel: 'Pesan', icon: MessageCircle, match: (p: string) => p === '/', mobilePrimary: true },
  { href: '/calls', label: 'Panggilan & Kontak', shortLabel: 'Panggilan', icon: Phone, match: (p: string) => p.startsWith('/calls') || p.startsWith('/contacts'), mobilePrimary: true },
  { href: '/groups', label: 'Grup', shortLabel: 'Grup', icon: Users, match: (p: string) => p.startsWith('/groups'), mobilePrimary: true },
  { href: '/community', label: 'Halaman & Fans Page', shortLabel: 'Halaman', icon: Globe2, match: (p: string) => p.startsWith('/community'), mobilePrimary: true },
  { href: '/wallet', label: 'Dompet & Komisi', shortLabel: 'Dompet', icon: Wallet, match: (p: string) => p.startsWith('/wallet') },
  { href: '/ads', label: 'Iklan Teks', shortLabel: 'Iklan', icon: Megaphone, match: (p: string) => p.startsWith('/ads') },
  { href: '/support', label: 'Kontak Support', shortLabel: 'Support', icon: LifeBuoy, match: (p: string) => p.startsWith('/support') },
  { href: '/settings', label: 'Pengaturan', shortLabel: 'Atur', icon: Settings, match: (p: string) => p.startsWith('/settings') },
  { href: '/admin/queues', label: 'Antrean & Iklan', shortLabel: 'Antrean', icon: Inbox, match: (p: string) => p.startsWith('/admin/queues'), adminOnly: true },
  { href: '/admin', label: 'Admin', shortLabel: 'Admin', icon: ShieldCheck, match: (p: string) => p === '/admin', adminOnly: true },
]

export function AppRail() {
  const pathname = usePathname()
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  const { data: isAdmin = false } = useSWR(
    'is-current-user-admin',
    () => isCurrentUserAdmin(),
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  )

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin)

  useEffect(() => {
    visibleItems.forEach((item) => {
      try {
        router.prefetch(item.href)
      } catch {
        // Ignore prefetch errors
      }
    })
  }, [router, isAdmin])
  const mobilePrimaryItems = visibleItems.filter((item) => item.mobilePrimary)
  const mobileMoreItems = visibleItems.filter((item) => !item.mobilePrimary)
  const isMoreActive = mobileMoreItems.some((item) => item.match(pathname))

  async function handleSignOut() {
    setMenuOpen(false)
    await authClient.signOut()
    router.push('/sign-in')
    router.refresh()
  }

  return (
    <>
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
                prefetch={true}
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

      {mounted && createPortal(
        <>
          <nav className="mobile-bottom-nav" aria-label="Navigasi mobile">
            {mobilePrimaryItems.map((item) => {
              const active = item.match(pathname)
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={`mobile-nav-item ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  <Icon size={20} strokeWidth={active ? 2.3 : 1.9} />
                  <span>{item.shortLabel}</span>
                </Link>
              )
            })}
            <button
              type="button"
              className={`mobile-nav-item ${menuOpen || isMoreActive ? 'is-active' : ''}`}
              aria-expanded={menuOpen}
              aria-label="Menu lainnya"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
              <span>Menu</span>
            </button>
          </nav>

          {menuOpen && (
            <div className="mobile-menu-backdrop" onClick={() => setMenuOpen(false)}>
              <div
                className="mobile-menu-sheet"
                role="dialog"
                aria-modal="true"
                aria-label="Menu aplikasi"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mobile-menu-header">
                  <div className="mobile-menu-brand">
                    <img src="/celoteh-logo.png" alt="Cuit Cuit" />
                    <span>Cuit Cuit</span>
                  </div>
                  <button type="button" className="mobile-menu-close" onClick={() => setMenuOpen(false)} aria-label="Tutup menu">
                    <X size={18} />
                  </button>
                </div>
                <div className="mobile-menu-list">
                  {mobileMoreItems.map((item) => {
                    const active = item.match(pathname)
                    const Icon = item.icon
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={true}
                        className={`mobile-menu-link ${active ? 'is-active' : ''}`}
                        onClick={() => setMenuOpen(false)}
                      >
                        <Icon size={18} />
                        <span>{item.label}</span>
                      </Link>
                    )
                  })}
                  <button type="button" className="mobile-menu-link mobile-menu-logout" onClick={() => void handleSignOut()}>
                    <LogOut size={18} />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>,
        document.body,
      )}
    </>
  )
}
