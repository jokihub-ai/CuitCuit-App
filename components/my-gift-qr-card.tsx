'use client'

import { useEffect, useState } from 'react'
import { Camera, Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react'
import { QrScannerModal } from '@/components/qr-scanner-modal'

export function MyGiftQrCard({ userId, userName }: { userId: string; userName: string }) {
  const [origin, setOrigin] = useState('')
  const [copied, setCopied] = useState(false)
  const [showScanner, setShowScanner] = useState(false)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const giftUrl = origin ? `${origin}/gift/${encodeURIComponent(userId)}` : ''
  const qrImgUrl = giftUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=12&data=${encodeURIComponent(giftUrl)}`
    : ''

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

  return (
    <div className="hc-card hc-field-stack" style={{ alignItems: 'center', textAlign: 'center' }}>
      <h3 style={{ margin: 0 }}>
        <QrCode size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
        QR Code Gift Saya
      </h3>
      <p className="hc-muted" style={{ margin: 0, maxWidth: 420 }}>
        Tunjukkan atau bagikan QR code ini. Orang lain cukup memindainya untuk mengirim gift langsung ke saldo dompet <strong>{userName}</strong>.
      </p>

      {qrImgUrl ? (
        <div style={{ padding: 14, borderRadius: 16, background: '#ffffff', border: '1px solid var(--border, #e2e8f0)', display: 'inline-block' }}>
          <img
            src={qrImgUrl}
            alt={`QR Gift ${userName}`}
            width={220}
            height={220}
            style={{ display: 'block', width: 220, height: 220 }}
          />
        </div>
      ) : (
        <div style={{ width: 248, height: 248, borderRadius: 16, background: '#f1f5f9', display: 'grid', placeItems: 'center', fontSize: 13, color: '#64748b' }}>
          Menyiapkan QR code…
        </div>
      )}

      {giftUrl && (
        <div style={{ fontSize: 12, color: '#475569', wordBreak: 'break-all', maxWidth: 380, padding: '6px 10px', borderRadius: 8, background: '#f8fafc', border: '1px solid var(--border, #e2e8f0)' }}>
          {giftUrl}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        <button type="button" className="hc-btn-primary" onClick={() => void handleCopy()} disabled={!giftUrl}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Link Disalin' : 'Salin Link Gift'}
        </button>
        {qrImgUrl && (
          <a
            className="hc-btn-small"
            href={qrImgUrl}
            download={`qr-gift-${userName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'cuit-cuit'}.png`}
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <Download size={14} /> Unduh QR
          </a>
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
