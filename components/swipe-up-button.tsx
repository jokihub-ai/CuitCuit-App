'use client'

import { type ReactNode, useRef, useState } from 'react'
import { ChevronUp } from 'lucide-react'

type SwipeUpButtonProps = {
  label: string
  ariaLabel: string
  variant: 'answer' | 'hangup'
  size?: 'md' | 'lg'
  icon: ReactNode
  onTrigger: () => void
  hintText?: string
}

const THRESHOLD_PX = 56
const MAX_DRAG_PX = 92

export function SwipeUpButton({
  label,
  ariaLabel,
  variant,
  size = 'lg',
  icon,
  onTrigger,
  hintText = 'Geser ke atas',
}: SwipeUpButtonProps) {
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const startYRef = useRef<number | null>(null)
  const triggeredRef = useRef(false)
  const pointerIdRef = useRef<number | null>(null)

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    triggeredRef.current = false
    startYRef.current = e.clientY
    pointerIdRef.current = e.pointerId
    setDragging(true)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore capture errors
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (startYRef.current === null || triggeredRef.current) return
    const delta = startYRef.current - e.clientY // positive when dragging upward
    const clamped = Math.max(0, Math.min(MAX_DRAG_PX, delta))
    setDragY(clamped)

    if (clamped >= THRESHOLD_PX) {
      triggeredRef.current = true
      startYRef.current = null
      setDragging(false)
      setDragY(0)
      try {
        if (pointerIdRef.current !== null) {
          e.currentTarget.releasePointerCapture(pointerIdRef.current)
        }
      } catch {
        // Ignore
      }
      onTrigger()
    }
  }

  function resetDrag(e: React.PointerEvent<HTMLButtonElement>) {
    startYRef.current = null
    setDragging(false)
    setDragY(0)
    try {
      if (pointerIdRef.current !== null) {
        e.currentTarget.releasePointerCapture(pointerIdRef.current)
      }
    } catch {
      // Ignore
    }
    pointerIdRef.current = null
  }

  const progress = Math.min(1, dragY / THRESHOLD_PX)

  return (
    <div className="hc-swipe-col">
      <div
        className="hc-swipe-track"
        aria-hidden="true"
        style={{ opacity: dragging ? 0.95 : 0.65 }}
      >
        <ChevronUp
          size={16}
          className="hc-swipe-chevron"
          style={{ transform: `translateY(${-progress * 8}px)` }}
        />
      </div>
      <button
        type="button"
        className={`hc-circle-btn hc-swipe-btn ${size === 'lg' ? 'hc-wa-btn-lg' : 'hc-wa-btn'} ${variant === 'answer' ? 'is-answer' : 'is-hangup'} ${dragging ? 'is-dragging' : ''}`}
        style={{
          transform: `translateY(${-dragY}px) scale(${1 + progress * 0.08})`,
          transition: dragging ? 'none' : 'transform 0.22s ease',
          touchAction: 'none',
        }}
        aria-label={`${ariaLabel} (${hintText})`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={resetDrag}
        onPointerCancel={resetDrag}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onTrigger()
          }
        }}
      >
        {icon}
      </button>
      <span className="hc-swipe-label">
        {dragging && progress > 0.35 ? 'Lepas…' : label}
      </span>
    </div>
  )
}
