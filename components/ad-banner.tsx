'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { ExternalLink, Megaphone } from 'lucide-react'
import { getActiveAds, type TextAdItem } from '@/app/actions/features'

export function AdBanner({ placement }: { placement: 'personal' | 'group' | 'fanspage' }) {
  const { data: ads = [] } = useSWR<TextAdItem[]>(
    ['text-ads', placement],
    () => getActiveAds(placement),
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  )

  const [index, setIndex] = useState(0)

  // Pick 1 ad on mount/navigation/refresh only (no auto-rotation timer)
  useEffect(() => {
    if (ads.length <= 1) {
      setIndex(0)
      return
    }
    setIndex(Math.floor(Math.random() * ads.length))
  }, [ads.length, placement])

  if (ads.length === 0) return null
  const ad = ads[index % ads.length]
  if (!ad) return null

  return (
    <div key={ad.id} className="hc-ad-banner" role="region" aria-label="Iklan teks">
      <span className="hc-ad-badge">
        <Megaphone size={12} /> Iklan
      </span>
      <div className="hc-ad-content">
        <strong>{ad.title}</strong>
        <span>{ad.body}</span>
      </div>
      {ad.targetUrl && (
        <a
          className="hc-ad-link"
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          Buka <ExternalLink size={12} />
        </a>
      )}
    </div>
  )
}
