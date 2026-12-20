'use client'

import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera, QrCode, X } from 'lucide-react'

function extractGiftPath(rawValue: string): string | null {
  const trimmed = rawValue.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    if (url.pathname.startsWith('/gift/')) {
      return url.pathname
    }
  } catch {
    // Not a full URL
  }
  if (trimmed.startsWith('/gift/')) return trimmed
  if (/^[a-zA-Z0-9_-]{6,}$/.test(trimmed)) return `/gift/${encodeURIComponent(trimmed)}`
  return null
}

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>
}

export function QrScannerModal({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [status, setStatus] = useState('Membuka kamera untuk memindai QR Code Gift…')
  const [cameraActive, setCameraActive] = useState(false)
  const [manualInput, setManualInput] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | null = null

    async function start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('Kamera tidak tersedia di perangkat/browser ini. Anda dapat menempelkan link gift di bawah.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play().catch(() => undefined)
        }
        setCameraActive(true)

        const DetectorCtor = (window as unknown as {
          BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike
        }).BarcodeDetector

        if (!DetectorCtor) {
          setStatus('Kamera aktif, tetapi pemindaian otomatis belum didukung browser ini. Tempel link QR Gift di bawah atau gunakan Chrome/Android.')
          return
        }

        const detector = new DetectorCtor({ formats: ['qr_code'] })
        setStatus('Arahkan kamera ke QR Code Gift…')

        timer = setInterval(async () => {
          if (cancelled || !videoRef.current || videoRef.current.readyState < 2) return
          try {
            const barcodes = await detector.detect(videoRef.current)
            const value = barcodes.find((b) => b.rawValue)?.rawValue
            if (value) {
              const target = extractGiftPath(value)
              if (target) {
                cancelled = true
                if (timer) clearInterval(timer)
                stream?.getTracks().forEach((t) => t.stop())
                onClose()
                router.push(target)
              } else {
                setError('QR code bukan tautan Gift Cuit Cuit yang valid.')
              }
            }
          } catch {
            // Ignore transient frame detection errors
          }
        }, 450)
      } catch {
        setStatus('Izin kamera ditolak atau kamera sedang dipakai aplikasi lain. Tempel link gift di bawah.')
      }
    }

    void start()

    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onClose, router])

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const target = extractGiftPath(manualInput)
    if (!target) {
      setError('Masukkan tautan /gift/... atau ID pengguna yang valid.')
      return
    }
    onClose()
    router.push(target)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR Code Gift"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        zIndex: 70,
      }}
      onClick={onClose}
    >
      <div
        className="hc-card hc-field-stack"
        style={{ width: '100%', maxWidth: 400, position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <QrCode size={18} /> Scan QR Code Gift
          </h3>
          <button type="button" className="clear-search" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '1 / 1',
            maxHeight: 280,
            borderRadius: 14,
            overflow: 'hidden',
            background: '#0f172a',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: cameraActive ? 'block' : 'none' }}
          />
          {!cameraActive && (
            <div style={{ color: '#94a3b8', textAlign: 'center', padding: 16 }}>
              <Camera size={32} style={{ marginBottom: 8 }} />
              <div style={{ fontSize: 13 }}>Menunggu kamera…</div>
            </div>
          )}
          {cameraActive && (
            <div
              style={{
                position: 'absolute',
                inset: '18%',
                border: '2px solid #2dd4bf',
                borderRadius: 14,
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.32)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>

        <p className="hc-muted" style={{ margin: 0, fontSize: 12 }}>{status}</p>
        {error && <div className="hc-alert" style={{ background: '#fef2f2', color: '#991b1b', fontSize: 13 }}>{error}</div>}

        <form onSubmit={handleManualSubmit} className="hc-field-stack" style={{ gap: 6 }}>
          <label style={{ fontSize: 12 }}>
            Atau tempel link Gift / ID pengguna
            <input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="https://.../gift/user-id"
            />
          </label>
          <button type="submit" className="hc-btn-small hc-self-start">
            <QrCode size={14} /> Buka Halaman Gift
          </button>
        </form>
      </div>
    </div>
  )
}
