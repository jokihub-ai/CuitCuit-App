'use client'

import { useEffect, useState } from 'react'
import { Camera, Check, Copy, Download, ExternalLink, QrCode, RefreshCw } from 'lucide-react'
import { QrScannerModal } from '@/components/qr-scanner-modal'

export function MyGiftQrCard({ userId, userName }: { userId: string; userName: string }) {
  const [origin, setOrigin] = useState('')
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [showScanner, setShowScanner] = useState(false)
  const [providerIdx, setProviderIdx] = useState(0)
  const [imgFailed, setImgFailed] = useState(false)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const giftUrl = origin ? `${origin}/gift/${encodeURIComponent(userId)}` : ''
  const providers = giftUrl
    ? [
        `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=12&data=${encodeURIComponent(giftUrl)}`,
        `https://quickchart.io/qr?size=280&margin=2&text=${encodeURIComponent(giftUrl)}`,
      ]
    : []
  const qrImgUrl = providers[providerIdx] ?? ''
  const fileName = `qr-gift-${userName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cuit-cuit'}.png`

  function handleImgError() {
    if (providerIdx + 1 < providers.length) {
      setProviderIdx((prev) => prev + 1)
    } else {
      setImgFailed(true)
    }
  }

  function handleRetryQr() {
    setImgFailed(false)
    setProviderIdx(0)
  }

  async function handleCopy() {
    if (!giftUrl) return
    try {
      await navigator.clipboard.writeText(giftUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback ignored
    }
  }

  async function handleDownload() {
    if (!qrImgUrl || downloading) return
    setDownloading(true)
    try {
      const res = await fetch(qrImgUrl)
      if (!res.ok) throw new Error('download_failed')
      const blob = await res.blob()
      const blobUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    } catch {
      window.open(qrImgUrl, '_blank', 'noopener,noreferrer')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="hc-card hc-field-stack hc-qr-card">
      <h3 style={{ margin: 0 }}>
        <QrCode size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
        QR Code Gift Saya
      </h3>
      <p className="hc-muted" style={{ margin: 0, maxWidth: 420 }}>
        Tunjukkan atau bagikan QR code ini. Orang lain cukup memindainya untuk mengirim gift langsung ke saldo dompet <strong>{userName}</strong>.
      </p>

      {qrImgUrl && !imgFailed ? (
        <div className="hc-qr-frame">
          <img
            key={qrImgUrl}
            src={qrImgUrl}
            alt={`QR Gift ${userName}`}
            width={220}
            height={220}
            loading="eager"
            onError={handleImgError}
            className="hc-qr-img"
          />
        </div>
      ) : imgFailed ? (
        <div className="hc-qr-placeholder">
          <span>QR code gagal dimuat. Periksa koneksi internet Anda.</span>
          <button type="button" className="hc-btn-small" onClick={handleRetryQr}>
            <RefreshCw size={14} /> Muat Ulang QR
          </button>
        </div>
      ) : (
        <div className="hc-qr-placeholder">
          Menyiapkan QR code…
        </div>
      )}

      {giftUrl && (
        <div className="hc-qr-url">
          {giftUrl}
        </div>
      )}

      <div className="hc-qr-actions">
        <button type="button" className="hc-btn-primary" onClick={() => void handleCopy()} disabled={!giftUrl}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Link Disalin' : 'Salin Link Gift'}
        </button>
        {qrImgUrl && !imgFailed && (
          <button type="button" className="hc-btn-small" onClick={() => void handleDownload()} disabled={downloading}>
            <Download size={14} /> {downloading ? 'Mengunduh…' : 'Unduh QR'}
          </button>
        )}
        <button type="button" className="hc-btn-small" onClick={() => setShowScanner(true)}>
          <Camera size={14} /> Scan QR Gift
        </button>
        {giftUrl && (
          <a className="hc-btn-small" href={giftUrl} style={{ textDecoration: 'none' }}>
            <ExternalLink size={14} /> Buka Halaman Gift
          </a>
        )}
      </div>
      {showScanner && <QrScannerModal onClose={() => setShowScanner(false)} />}
    </div>
  )
}
