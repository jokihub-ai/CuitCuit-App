'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

const REVEAL_SELECTOR = [
  '.hc-card',
  '.post-card',
  '.conversation-row',
  '.page-list-item',
  '.hc-list-row',
].join(', ')

const PAGE_CONTAINER_SELECTOR = [
  '.hc-main-area',
  '.community-workspace',
  '.inbox-panel',
  '.auth-card',
].join(', ')

export function MotionProvider() {
  const pathname = usePathname()
  const [navProgress, setNavProgress] = useState(0)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) return

    // 1. Subtle top progress sweep on route change
    setNavProgress(28)
    const t1 = window.setTimeout(() => setNavProgress(78), 60)
    const t2 = window.setTimeout(() => setNavProgress(100), 190)
    const t3 = window.setTimeout(() => setNavProgress(0), 380)

    // 2. Smooth page container entrance via Web Animations API
    const containers = document.querySelectorAll<HTMLElement>(PAGE_CONTAINER_SELECTOR)
    containers.forEach((el) => {
      if (typeof el.animate !== 'function') return
      el.animate(
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0px)' },
        ],
        {
          duration: 300,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
        },
      )
    })

    // 3. Staggered viewport reveal for cards & list rows using IntersectionObserver
    const animated = new WeakSet<Element>()
    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              let batchIndex = 0
              entries.forEach((entry) => {
                if (!entry.isIntersecting) return
                const target = entry.target as HTMLElement
                observer?.unobserve(target)
                if (animated.has(target) || typeof target.animate !== 'function') return
                animated.add(target)

                const delay = Math.min(batchIndex * 38, 220)
                batchIndex += 1
                target.animate(
                  [
                    { opacity: 0, transform: 'translateY(12px) scale(0.99)' },
                    { opacity: 1, transform: 'translateY(0px) scale(1)' },
                  ],
                  {
                    duration: 320,
                    delay,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    fill: 'backwards',
                  },
                )
              })
            },
            { threshold: 0.05, rootMargin: '0px 0px 40px 0px' },
          )
        : null

    const bindTimer = window.setTimeout(() => {
      if (!observer) return
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
        if (!animated.has(el)) observer.observe(el)
      })
    }, 40)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearTimeout(t3)
      window.clearTimeout(bindTimer)
      observer?.disconnect()
    }
  }, [pathname])

  if (navProgress === 0) return null

  return (
    <div
      className="hc-route-progress"
      aria-hidden="true"
      style={{
        width: `${navProgress}%`,
        opacity: navProgress === 100 ? 0 : 1,
      }}
    />
  )
}
