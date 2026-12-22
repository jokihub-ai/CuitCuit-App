'use client'

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera, ImagePlus, QrCode, X } from 'lucide-react'

function extractGiftPath(rawValue: string): string | null {
  const trimmed = rawValue.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    const cleanPath = url.pathname.replace(/\/+$/, '')
    if (cleanPath.startsWith('/gift/')) {
      return cleanPath
    }
  } catch {
    // Not a full URL
  }
  const noQuery = trimmed.split('?')[0].split('#')[0].replace(/\/+$/, '')
  if (noQuery.startsWith('/gift/')) return noQuery
  if (noQuery.startsWith('gift/')) return `/${noQuery}`
  if (/^[a-zA-Z0-9_-]{6,}$/.test(noQuery)) return `/gift/${encodeURIComponent(noQuery)}`
  return null
}

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap) => Promise<Array<{ rawValue?: string }>>
}

type JsQRLike = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst' },
) => { data: string } | null

declare global {
  interface Window {
    jsQR?: JsQRLike
  }
}

let jsQRLoadPromise: Promise<JsQRLike | null> | null = null

function loadJsQR(): Promise<JsQRLike | null> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if (window.jsQR) return Promise.resolve(window.jsQR)
  if (jsQRLoadPromise) return jsQRLoadPromise

  jsQRLoadPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-jsqr-loader="true"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(window.jsQR ?? null), { once: true })
      existing.addEventListener('error', () => {
        jsQRLoadPromise = null
        resolve(null)
      }, { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js'
    script.async = true
    script.crossOrigin = 'anonymous'
    script.dataset.jsqrLoader = 'true'
    script.onload = () => resolve(window.jsQR ?? null)
    script.onerror = () => {
      jsQRLoadPromise = null
      resolve(null)
    }
    document.head.appendChild(script)
  })

  return jsQRLoadPromise
}

async function drawImageFileToCanvas(file: File, canvas: HTMLCanvasElement, maxSide = 1280): Promise<CanvasRenderingContext2D> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas tidak tersedia')

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.floor(bitmap.width * scale))
      canvas.height = Math.max(1, Math.floor(bitmap.height * scale))
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close?.()
      return ctx
    } catch {
      // Fallback to HTMLImageElement below for Safari / WebView compatibility
    }
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Gambar tidak dapat dibuka'))
      el.src = objectUrl
    })
    const naturalW = img.naturalWidth || img.width
    const naturalH = img.naturalHeight || img.height
    const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH))
    canvas.width = Math.max(1, Math.floor(naturalW * scale))
    canvas.height = Math.max(1, Math.floor(naturalH * scale))
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return ctx
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function QrScannerModal({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const onCloseRef = useRef(onClose)
  const routerRef = useRef(router)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)
  const stopRef = useRef<() => void>(() => undefined)

  const [status, setStatus] = useState('Membuka kamera untuk memindai QR Code Gift…')
  const [cameraActive, setCameraActive] = useState(false)
  const [manualInput, setManualInput] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    routerRef.current = router
  }, [router])

  function navigateToGift(target: string) {
    stopRef.current()
    routerRef.current.push(target)
    window.setTimeout(() => {
      onCloseRef.current()
    }, 60)
  }

  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    let detectInFlight = false
    let lastInvalidNoticeAt = 0

    const stopEverything = () => {
      cancelled = true
      if (timer) {
        clearInterval(timer)
        timer = null
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        stream = null
      }
      const video = videoRef.current
      if (video) {
        video.srcObject = null
      }
    }

    stopRef.current = stopEverything

    const handleDecodedValue = (value: string): boolean => {
      const target = extractGiftPath(value)
      if (target) {
        stopEverything()
        routerRef.current.push(target)
        window.setTimeout(() => {
          onCloseRef.current()
        }, 60)
        return true
      }
      const now = Date.now()
      if (now - lastInvalidNoticeAt > 1800) {
        lastInvalidNoticeAt = now
        setError('QR code bukan tautan Gift Cuit Cuit yang valid.')
      }
      return false
    }

    async function start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('Kamera tidak tersedia di perangkat/browser ini. Gunakan foto QR atau tempel link gift di bawah.')
        return
      }

      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          })
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        }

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

        let nativeDetector: BarcodeDetectorLike | null = null
        if (DetectorCtor) {
          try {
            nativeDetector = new DetectorCtor({ formats: ['qr_code'] })
          } catch {
            nativeDetector = null
          }
        }

        let jsQRDecoder: JsQRLike | null = null
        if (!nativeDetector) {
          setStatus('Memuat pemindai QR Code…')
          jsQRDecoder = await loadJsQR()
          if (cancelled) return
          if (!jsQRDecoder) {
            setStatus('Pemindai otomatis tidak dapat dimuat. Pilih foto QR atau tempel link Gift di bawah.')
            return
          }
        }

        setStatus('Arahkan kamera ke QR Code Gift…')

        timer = setInterval(async () => {
          if (cancelled || detectInFlight) return
          const v = videoRef.current
          if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) return

          detectInFlight = true
          try {
            if (nativeDetector) {
              const barcodes = await nativeDetector.detect(v)
              const value = barcodes.find((b) => b.rawValue)?.rawValue
              if (value && handleDecodedValue(value)) return
            } else if (jsQRDecoder) {
              if (!canvasRef.current) {
                canvasRef.current = document.createElement('canvas')
              }
              const canvas = canvasRef.current
              const maxSide = 640
              const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight))
              const w = Math.max(1, Math.floor(v.videoWidth * scale))
              const h = Math.max(1, Math.floor(v.videoHeight * scale))
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w
                canvas.height = h
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true })
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h)
                const imgData = ctx.getImageData(0, 0, w, h)
                const code = jsQRDecoder(imgData.data, w, h, { inversionAttempts: 'attemptBoth' })
                if (code?.data && handleDecodedValue(code.data)) return
              }
            }
          } catch {
            // Ignore transient frame errors
          } finally {
            detectInFlight = false
          }
        }, 220)
      } catch {
        if (!cancelled) {
          setStatus('Izin kamera ditolak atau kamera sedang dipakai aplikasi lain. Pilih foto QR atau tempel link gift di bawah.')
        }
      }
    }

    void start()

    return () => {
      stopEverything()
    }
  }, [])

  async function handleGalleryFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setStatus('Membaca QR Code dari gambar…')

    try {
      const canvas = document.createElement('canvas')
      const ctx = await drawImageFileToCanvas(file, canvas, 1280)

      let decoded: string | null = null
      const DetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike
      }).BarcodeDetector
      if (DetectorCtor) {
        try {
          const detector = new DetectorCtor({ formats: ['qr_code'] })
          const found = await detector.detect(canvas)
          decoded = found.find((b) => b.rawValue)?.rawValue ?? null
        } catch {
          decoded = null
        }
      }

      if (!decoded) {
        setStatus('Menganalisis QR Code dari gambar…')
        const jsQR = await loadJsQR()
        if (jsQR) {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
          decoded = jsQR(imgData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' })?.data ?? null
        }
      }

      if (!decoded) {
        setError('QR Code tidak terdeteksi pada gambar. Pastikan gambar jelas dan tidak terpotong.')
        setStatus('Arahkan kamera ke QR Code Gift…')
        return
      }

      const target = extractGiftPath(decoded)
      if (!target) {
        setError('QR code bukan tautan Gift Cuit Cuit yang valid.')
        setStatus('Arahkan kamera ke QR Code Gift…')
        return
      }

      navigateToGift(target)
    } catch {
      setError('Gagal membaca gambar QR Code. Coba gambar lain atau tempel link di bawah.')
      setStatus('Arahkan kamera ke QR Code Gift…')
    }
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const target = extractGiftPath(manualInput)
    if (!target) {
      setError('Masukkan tautan /gift/... atau ID pengguna yang valid.')
      return
    }
    navigateToGift(target)
  }

  return (
    <div
      className="hc-modal-backdrop"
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
        zIndex: 9700,
      }}
      onClick={() => {
        stopRef.current()
        onCloseRef.current()
      }}
    >
      <div
        className="hc-card hc-field-stack"
        style={{ width: '100%', maxWidth: 400, maxHeight: '90dvh', overflowY: 'auto', position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <QrCode size={18} /> Scan QR Code Gift
          </h3>
          <button
            type="button"
            className="clear-search"
            onClick={() => {
              stopRef.current()
              onCloseRef.current()
            }}
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '1 / 1',
            maxHeight: 260,
            borderRadius: 14,
            overflow: 'hidden',
            background: '#0f172a',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: cameraActive ? 1 : 0,
              transition: 'opacity 0.2s ease',
            }}
          />
          {!cameraActive && (
            <div style={{ position: 'absolute', color: '#94a3b8', textAlign: 'center', padding: 16 }}>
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

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="file-input-hidden"
          onChange={(e) => void handleGalleryFile(e)}
        />
        <button
          type="button"
          className="hc-btn-small hc-self-start"
          onClick={() => galleryInputRef.current?.click()}
        >
          <ImagePlus size={14} /> Scan dari Gambar / Galeri
        </button>

        <form onSubmit={handleManualSubmit} className="hc-field-stack" style={{ gap: 6 }}>
          <label style={{ fontSize: 12 }}>
            Atau tempel link Gift / ID pengguna
            <input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="https://.../gift/user-id"
            />
          </label>
          <button type="submit" className="hc-btn-primary hc-self-start">
            <QrCode size={14} /> Buka Halaman Gift
          </button>
        </form>
      </div>
    </div>
  )
}
