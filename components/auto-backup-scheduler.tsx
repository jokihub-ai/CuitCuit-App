'use client'

import { useEffect, useRef } from 'react'
import { runAutoBackupIfDue } from '@/lib/local-backup'

export function AutoBackupScheduler() {
  const runningRef = useRef(false)

  useEffect(() => {
    async function check() {
      if (runningRef.current) return
      runningRef.current = true
      try {
        await runAutoBackupIfDue()
      } catch {
        // Silent background check (e.g. when signed out)
      } finally {
        runningRef.current = false
      }
    }

    // Check shortly after app load and then every 30s to catch local 00:00 rollover
    const initial = window.setTimeout(() => void check(), 4000)
    const interval = window.setInterval(() => void check(), 30_000)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(interval)
    }
  }, [])

  return null
}
