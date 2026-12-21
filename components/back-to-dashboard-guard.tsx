'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'

function shouldGuardPath(pathname: string): boolean {
  if (!pathname || pathname === '/') return false
  if (pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up')) return false
  return true
}

/**
 * Mengarahkan tombol Back browser/perangkat langsung ke dasbor ('/')
 * saat pengguna berada di halaman selain dasbor, tanpa memengaruhi
 * posisi halaman saat refresh (reload).
 */
export function BackToDashboardGuard() {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!shouldGuardPath(pathname)) return

    const currentUrl = window.location.href
    const currentState = (window.history.state && typeof window.history.state === 'object')
      ? window.history.state
      : {}

    // Hanya tambahkan sentinel jika belum ada untuk pathname ini
    // (mencegah duplikasi entri riwayat saat halaman di-refresh)
    if (currentState.__hcBackGuard !== pathname) {
      window.history.replaceState(
        { ...currentState, __hcBackBase: pathname },
        '',
        currentUrl,
      )
      window.history.pushState(
        { ...currentState, __hcBackGuard: pathname },
        '',
        currentUrl,
      )
    }

    const handlePopState = () => {
      // Abaikan jika sudah berada di dasbor
      if (window.location.pathname === '/') return
      router.replace('/')
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [pathname, router])

  return null
}
