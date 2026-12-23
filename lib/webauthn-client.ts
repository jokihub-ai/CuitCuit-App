'use client'

function randomChallenge(length = 32): Uint8Array {
  const bytes = new Uint8Array(length)
  window.crypto.getRandomValues(bytes)
  return bytes
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/')
  const padLen = (4 - (padded.length % 4)) % 4
  const binary = atob(padded + '='.repeat(padLen))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if (!window.PublicKeyCredential || !navigator.credentials) return false
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

export async function registerFingerprintCredential(params: {
  userId: string
  userName: string
  userDisplayName?: string
}): Promise<{ credentialId: string; deviceLabel: string }> {
  const available = await isPlatformBiometricAvailable()
  if (!available) {
    throw new Error('Perangkat atau browser ini tidak mendukung autentikasi sidik jari / biometrik.')
  }

  const encoder = new TextEncoder()
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomChallenge() as BufferSource,
      rp: {
        name: 'Cuit Cuit',
        id: window.location.hostname,
      },
      user: {
        id: encoder.encode(params.userId) as BufferSource,
        name: params.userName || params.userId,
        displayName: params.userDisplayName || params.userName || 'Pengguna Cuit Cuit',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },   // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null

  if (!credential) {
    throw new Error('Registrasi sidik jari dibatalkan.')
  }

  const deviceLabel = /Android/i.test(navigator.userAgent)
    ? 'Perangkat Android'
    : /iPhone|iPad|iPod/i.test(navigator.userAgent)
      ? 'Perangkat Apple (Touch ID / Face ID)'
      : 'Perangkat Desktop'

  return {
    credentialId: bufferToBase64Url(credential.rawId),
    deviceLabel,
  }
}

export async function verifyFingerprintCredential(credentialId: string): Promise<boolean> {
  const available = await isPlatformBiometricAvailable()
  if (!available) {
    throw new Error('Perangkat atau browser ini tidak mendukung verifikasi sidik jari / biometrik.')
  }

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: randomChallenge() as BufferSource,
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: base64UrlToUint8Array(credentialId) as BufferSource,
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  })

  return Boolean(assertion)
}
