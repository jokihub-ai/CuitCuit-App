'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, Loader2 } from 'lucide-react'

const PULL_THRESHOLD = 68
const MAX_PULL = 112
const DEADZONE = 10

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="slider"]',
    ),
  )
}

function isBlockingOverlayOpen(): boolean {
  return Boolean(
    document.querySelector(
      '[role="dialog"][aria-modal="true"], .hc-modal-backdrop, .hc-ref-backdrop',
    ),
  )
}

function findScrollableAncestor(target: EventTarget | null): HTMLElement | null {
  let el: HTMLElement | null = target instanceof HTMLElement ? target : null
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el)
    const overflowY = style.overflowY
    const canScroll = (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1
    if (canScroll) return el
    el = el.parentElement
  }
  return null
}

function isAtTop(scrollEl: HTMLElement | null): boolean {
  const windowScrollTop =
    window.scrollY ||
    document.scrollingElement?.scrollTop ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  if (windowScrollTop > 2) return false
  if (scrollEl && scrollEl.scrollTop > 2) return false
  return true
}

export function PullToRefresh() {
  const [pullDistance, setPullDistance] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  const startYRef = useRef<number | null>(null)
  const startXRef = useRef<number | null>(null)
  const scrollElRef = useRef<HTMLElement | null>(null)
  const pullingRef = useRef(false)
  const pullDistanceRef = useRef(0)
  const refreshingRef = useRef(false)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const reset = () => {
      startYRef.current = null
      startXRef.current = null
      scrollElRef.current = null
      pullingRef.current = false
      pullDistanceRef.current = 0
      if (!refreshingRef.current) {
        setPullDistance(0)
      }
    }

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current) return
      if (e.touches.length !== 1) return
      if (isBlockingOverlayOpen()) return
      if (isEditableElement(e.target)) return

      const scrollEl = findScrollableAncestor(e.target)
      if (!isAtTop(scrollEl)) return

      const touch = e.touches[0]
      startYRef.current = touch.clientY
      startXRef.current = touch.clientX
      scrollElRef.current = scrollEl
      pullingRef.current = false
      pullDistanceRef.current = 0
    }

    const onTouchMove = (e: TouchEvent) => {
      if (refreshingRef.current) return
      if (startYRef.current === null || startXRef.current === null) return
      if (e.touches.length !== 1) {
        reset()
        return
      }

      const touch = e.touches[0]
      const dy = touch.clientY - startYRef.current
      const dx = touch.clientX - startXRef.current

      if (!pullingRef.current) {
        // User scrolled down/up normally or swiped horizontally
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 1.2) {
          reset()
          return
        }
        if (!isAtTop(scrollElRef.current)) {
          reset()
          return
        }
        if (dy < DEADZONE) return
        pullingRef.current = true
      }

      if (dy <= 0) {
        pullDistanceRef.current = 0
        setPullDistance(0)
        return
      }

      if (!isAtTop(scrollElRef.current)) {
        reset()
        return
      }

      // Apply smooth rubber-band resistance
      const resisted = Math.min(MAX_PULL, (dy - DEADZONE) * 0.52)
      pullDistanceRef.current = resisted
      setPullDistance(resisted)

      if (e.cancelable) {
        e.preventDefault()
      }
    }

    const onTouchEnd = () => {
      if (refreshingRef.current) return
      const finalPull = pullDistanceRef.current
      const wasPulling = pullingRef.current

      if (wasPulling && finalPull >= PULL_THRESHOLD) {
        refreshingRef.current = true
        setRefreshing(true)
        setPullDistance(58)
        pullingRef.current = false
        startYRef.current = null
        startXRef.current = null
        scrollElRef.current = null

        window.setTimeout(() => {
          window.location.reload()
        }, 260)
        return
      }

      reset()
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchmove', onTouchMove, { passive: false })
    document.addEventListener('touchend', onTouchEnd, { passive: true })
    document.addEventListener('touchcancel', reset, { passive: true })

    return () => {
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('touchend', onTouchEnd)
      document.removeEventListener('touchcancel', reset)
    }
  }, [])

  const visible = refreshing || pullDistance > 2
  if (!visible) return null

  const ready = pullDistance >= PULL_THRESHOLD
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD)
  const translateY = Math.min(64, pullDistance * 0.85)

  return (
    <div
      className="hc-ptr-overlay"
      aria-live="polite"
      aria-busy={refreshing}
      style={{
        transform: `translate3d(-50%, ${translateY - 48}px, 0)`,
        opacity: refreshing ? 1 : Math.min(1, progress * 1.15),
      }}
    >
      <div className={`hc-ptr-pill ${ready || refreshing ? 'is-ready' : ''}`}>
        {refreshing ? (
          <Loader2 size={16} className="hc-ptr-spinner" />
        ) : (
          <ArrowDown
            size={16}
            className="hc-ptr-arrow"
            style={{ transform: ready ? 'rotate(180deg)' : 'rotate(0deg)' }}
          />
        )}
        <span>
          {refreshing
            ? 'Memperbarui…'
            : ready
              ? 'Lepas untuk memperbarui'
              : 'Tarik untuk memperbarui'}
        </span>
      </div>
    </div>
  )
}
