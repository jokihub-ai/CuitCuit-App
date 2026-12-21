'use client'

import Script from 'next/script'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

declare global {
  interface Window {
    HaloAnim?: {
      showSplash: () => void
      showLoading: (message?: string) => void
      hideLoading: () => void
      confirm: (options?: {
        title?: string
        message?: string
        confirmText?: string
        cancelText?: string
        danger?: boolean
      }) => Promise<boolean>
      notify: (message: string, type?: 'info' | 'success' | 'error') => void
    }
  }
}

export function HaloAnimationsProvider() {
  const pathname = usePathname()

  // Smooth subtle transition cue on every menu navigation
  useEffect(() => {
    if (typeof document === 'undefined') return
    const main = document.querySelector('main')
    if (!main) return
    main.classList.remove('halo-page-enter')
    // Trigger reflow safely
    void main.getBoundingClientRect()
    main.classList.add('halo-page-enter')
    const handleEnd = () => main.classList.remove('halo-page-enter')
    main.addEventListener('animationend', handleEnd, { once: true })
    return () => {
      main.removeEventListener('animationend', handleEnd)
    }
  }, [pathname])

  return <Script src="/js/halo-animations.js" strategy="afterInteractive" />
}
