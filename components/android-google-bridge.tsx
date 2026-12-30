'use client'

import { useEffect } from 'react'
import { authClient } from '@/lib/auth-client'

declare global {
  interface Window {
    __cuitcuitGoogleBridgeReady?: boolean
    onAndroidGoogleSignIn?: (
      idToken: string,
      accessToken?: string,
    ) => Promise<{ ok: boolean; error?: string }>
  }
}

export function AndroidGoogleBridge() {
  useEffect(() => {
    if (typeof window === 'undefined') return

    window.onAndroidGoogleSignIn = async (idToken: string, accessToken?: string) => {
      const trimmedIdToken = typeof idToken === 'string' ? idToken.trim() : ''
      if (!trimmedIdToken) {
        const message = 'Token Google tidak valid.'
        window.dispatchEvent(new CustomEvent('cuitcuit:android-google-signin-error', { detail: message }))
        return { ok: false, error: message }
      }

      window.dispatchEvent(new CustomEvent('cuitcuit:android-google-signin-start'))
      try {
        const result = await authClient.signIn.social({
          provider: 'google',
          idToken: {
            token: trimmedIdToken,
            ...(typeof accessToken === 'string' && accessToken.trim()
              ? { accessToken: accessToken.trim() }
              : {}),
          },
        })

        if (result?.error) {
          const message = result.error.message || 'Gagal masuk dengan Google dari perangkat.'
          window.dispatchEvent(new CustomEvent('cuitcuit:android-google-signin-error', { detail: message }))
          return { ok: false, error: message }
        }

        window.dispatchEvent(new CustomEvent('cuitcuit:android-google-signin-success'))
        window.location.replace('/')
        return { ok: true }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal masuk dengan Google dari perangkat.'
        window.dispatchEvent(new CustomEvent('cuitcuit:android-google-signin-error', { detail: message }))
        return { ok: false, error: message }
      }
    }

    window.__cuitcuitGoogleBridgeReady = true

    return () => {
      window.__cuitcuitGoogleBridgeReady = false
    }
  }, [])

  return null
}
