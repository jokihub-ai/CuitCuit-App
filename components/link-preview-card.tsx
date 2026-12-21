'use client'

import { useEffect, useState } from 'react'
import { Globe2, X } from 'lucide-react'
import type { LinkPreviewData } from '@/app/api/link-preview/route'

const URL_REGEX = /(https?:\/\/[^\s<>"{}|\\^`[\]]+)/i
const previewMemoryCache = new Map<string, LinkPreviewData>()

export function extractFirstUrl(text: string): string | null {
  const match = text.match(URL_REGEX)
  if (!match?.[1]) return null
  return match[1].replace(/[.,!?;:)\]]+$/, '')
}

export function LinkPreviewCard({
  url,
  onDismiss,
  compact = false,
}: {
  url: string
  onDismiss?: () => void
  compact?: boolean
}) {
  const [data, setData] = useState<LinkPreviewData | null>(() => previewMemoryCache.get(url) ?? null)
  const [loading, setLoading] = useState(!previewMemoryCache.has(url))
  const [imgError, setImgError] = useState(false)

  useEffect(() => {
    setImgError(false)
    const cached = previewMemoryCache.get(url)
    if (cached) {
      setData(cached)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/link-preview?url=${encodeURIComponent(url)}`)
        if (!res.ok) throw new Error('preview failed')
        const json = (await res.json()) as LinkPreviewData
        previewMemoryCache.set(url, json)
        if (!cancelled) setData(json)
      } catch {
        let domain = url
        try {
          domain = new URL(url).hostname.replace(/^www\./, '')
        } catch {
          // keep raw
        }
        const fallback: LinkPreviewData = { url, domain, title: domain, description: '', image: null }
        if (!cancelled) setData(fallback)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, compact ? 150 : 350)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [url, compact])

  if (loading && !data) {
    return (
      <div className={`link-preview-card is-loading ${compact ? 'is-compact' : ''}`}>
        <div className="link-preview-thumb is-placeholder">
          <Globe2 size={20} />
        </div>
        <div className="link-preview-body">
          <strong>Memuat pratinjau…</strong>
          <small>{url}</small>
        </div>
        {onDismiss && (
          <button type="button" className="link-preview-dismiss" onClick={onDismiss} aria-label="Tutup pratinjau link">
            <X size={15} />
          </button>
        )}
      </div>
    )
  }

  if (!data) return null

  const content = (
    <>
      <div className={`link-preview-thumb ${!data.image || imgError ? 'is-placeholder' : ''}`}>
        {data.image && !imgError ? (
          <img src={data.image} alt="" onError={() => setImgError(true)} />
        ) : (
          <Globe2 size={22} />
        )}
      </div>
      <div className="link-preview-body">
        <strong>{data.title || data.domain}</strong>
        {data.description && <span>{data.description}</span>}
        <small>{data.domain}</small>
      </div>
    </>
  )

  if (onDismiss) {
    return (
      <div className="link-preview-card is-composer">
        {content}
        <button type="button" className="link-preview-dismiss" onClick={onDismiss} aria-label="Tutup pratinjau link">
          <X size={15} />
        </button>
      </div>
    )
  }

  return (
    <a
      className={`link-preview-card ${compact ? 'is-compact' : ''}`}
      href={data.url}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      {content}
    </a>
  )
}
