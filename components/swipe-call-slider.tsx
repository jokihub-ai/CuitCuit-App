'use client'

import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Phone, PhoneOff, Video } from 'lucide-react'

type SwipeCallSliderProps = {
  callType: 'voice' | 'video'
  onAccept: () => void
  onReject: () => void
}

const TRACK_MAX_PX = 316
const THUMB_SIZE = 56
const TRACK_PADDING = 5

export function SwipeCallSlider({ callType, onAccept, onReject }: SwipeCallSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const [dragX, setDragX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const startXRef = useRef<number | null>(null)
  const maxDragRef = useRef<number>(100)
  const triggeredRef = useRef(false)
  const pointerIdRef = useRef<number | null>(null)

  function getMaxDrag() {
    const width = trackRef.current?.clientWidth ?? TRACK_MAX_PX
    return Math.max(58, (width - THUMB_SIZE - TRACK_PADDING * 2) / 2)
  }

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    triggeredRef.current = false
    startXRef.current = e.clientX
    maxDragRef.current = getMaxDrag()
    pointerIdRef.current = e.pointerId
    setDragging(true)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore capture errors
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (startXRef.current === null || triggeredRef.current) return
    const maxDrag = maxDragRef.current
    const delta = e.clientX - startXRef.current
    const clamped = Math.max(-maxDrag, Math.min(maxDrag, delta))
    setDragX(clamped)

    const threshold = maxDrag * 0.72
    if (Math.abs(clamped) >= threshold) {
      const accepted = clamped > 0
      triggeredRef.current = true
      startXRef.current = null
      setDragging(false)
      setDragX(accepted ? maxDrag : -maxDrag)
      try {
        if (pointerIdRef.current !== null) {
          e.currentTarget.releasePointerCapture(pointerIdRef.current)
        }
      } catch {
        // Ignore
      }
      pointerIdRef.current = null
      if (accepted) {
        onAccept()
      } else {
        onReject()
      }
    }
  }

  function resetDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (triggeredRef.current) return
    startXRef.current = null
    setDragging(false)
    setDragX(0)
    try {
      if (pointerIdRef.current !== null) {
        e.currentTarget.releasePointerCapture(pointerIdRef.current)
      }
    } catch {
      // Ignore
    }
    pointerIdRef.current = null
  }

  const maxDrag = maxDragRef.current || 100
  const ratio = Math.max(-1, Math.min(1, dragX / maxDrag))
  const isRejecting = ratio < -0.18
  const isAccepting = ratio > 0.18

  const trackStateClass = isAccepting
    ? 'is-accepting'
    : isRejecting
      ? 'is-rejecting'
      : ''

  return (
    <div className="hc-call-slider-wrap">
      <div
        ref={trackRef}
        className={`hc-call-slider-track ${trackStateClass}`}
        role="group"
        aria-label="Geser kiri untuk menolak, geser kanan untuk mengangkat panggilan"
      >
        <div
          className="hc-call-slider-side is-left"
          aria-hidden="true"
          style={{ opacity: isAccepting ? 0.18 : Math.min(1, 0.85 + Math.max(0, -ratio) * 0.15) }}
        >
          <span className="hc-call-slider-chevrons is-left">
            <ChevronLeft size={24} strokeWidth={2.8} className="hc-chev c3" />
            <ChevronLeft size={24} strokeWidth={2.8} className="hc-chev c2" />
            <ChevronLeft size={24} strokeWidth={2.8} className="hc-chev c1" />
          </span>
        </div>

        <button
          type="button"
          className={`hc-call-slider-thumb ${!dragging && !triggeredRef.current ? 'is-ringing-vibrate' : ''} ${isRejecting ? 'is-rejecting' : isAccepting ? 'is-accepting' : ''} ${dragging ? 'is-dragging' : ''}`}
          style={{
            transform: `translate(-50%, -50%) translateX(${dragX}px) scale(${dragging ? 1.06 : 1})`,
            transition: dragging ? 'none' : 'transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), color 0.18s ease, box-shadow 0.18s ease',
            touchAction: 'none',
          }}
          aria-label="Tombol geser panggilan: tekan panah kiri untuk menolak, panah kanan untuk mengangkat"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={resetDrag}
          onPointerCancel={resetDrag}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault()
              onAccept()
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault()
              onReject()
            }
          }}
        >
          <span className="hc-call-slider-thumb-icon">
            {isRejecting ? (
              <PhoneOff size={25} strokeWidth={2.4} />
            ) : callType === 'video' ? (
              <Video size={25} strokeWidth={2.4} />
            ) : (
              <Phone size={25} strokeWidth={2.4} />
            )}
          </span>
        </button>

        <div
          className="hc-call-slider-side is-right"
          aria-hidden="true"
          style={{ opacity: isRejecting ? 0.18 : Math.min(1, 0.85 + Math.max(0, ratio) * 0.15) }}
        >
          <span className="hc-call-slider-chevrons is-right">
            <ChevronRight size={24} strokeWidth={2.8} className="hc-chev c1" />
            <ChevronRight size={24} strokeWidth={2.8} className="hc-chev c2" />
            <ChevronRight size={24} strokeWidth={2.8} className="hc-chev c3" />
          </span>
        </div>
      </div>

      <p className="hc-call-slider-hint" aria-hidden="true">
        {isAccepting
          ? 'Lepas untuk mengangkat'
          : isRejecting
            ? 'Lepas untuk menutup'
            : '← Tolak · Angkat →'}
      </p>
    </div>
  )
}
