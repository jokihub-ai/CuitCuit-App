'use client'

import useSWR from 'swr'
import { ExternalLink, Megaphone } from 'lucide-react'
import { getActiveAds, type TextAdItem } from '@/app/actions/features'

export function AdBanner({ placement }: { placement: 'personal' | 'group' | 'fanspage' }) {
  const { data: ads = [] } = useSWR<TextAdItem[]>(
    ['text-ads', placement],
    () => getActiveAds(placement),
    { refreshInterval: 30000, revalidateOnFocus: false },
  )

  if (ads.length === 0) return null
  const ad = ads[0]

  return (
    <div className="hc-ad-banner" role="region" aria-label="Iklan teks">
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
