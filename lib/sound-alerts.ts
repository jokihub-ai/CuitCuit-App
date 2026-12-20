let audioCtx: AudioContext | null = null
let ringtoneTimer: number | null = null
let vibTimer: number | null = null
let activeNodes: OscillatorNode[] = []
let unlockBound = false

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!audioCtx) {
    audioCtx = new Ctor()
  }
  return audioCtx
}

function safeVibrate(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern)
    } catch {
      // Ignore unsupported vibrate
    }
  }
}

export function unlockAudioAlerts() {
  if (typeof window === 'undefined' || unlockBound) return
  unlockBound = true

  const unlock = () => {
    const ctx = getAudioContext()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined)
    }
    // Also opportunistically request notification permission on user gesture if default
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined)
    }
  }

  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('touchstart', unlock, { passive: true })
  window.addEventListener('keydown', unlock, { passive: true })
}

function playTone(freq: number, startOffset: number, duration: number, volume: number) {
  const ctx = getAudioContext()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined)
  }

  const now = ctx.currentTime + startOffset
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, now)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.025)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + duration + 0.02)
  activeNodes.push(osc)
  osc.onended = () => {
    activeNodes = activeNodes.filter((n) => n !== osc)
  }
}

function playRingBurst() {
  // Classic WhatsApp-like melodic double ring
  playTone(659.25, 0.0, 0.28, 0.22)  // E5
  playTone(880.0, 0.0, 0.28, 0.14)   // A5 harmonic
  playTone(659.25, 0.36, 0.28, 0.22) // E5
  playTone(880.0, 0.36, 0.28, 0.14)  // A5 harmonic
  playTone(783.99, 0.72, 0.42, 0.20) // G5
  safeVibrate([450, 200, 450])
}

export function startRingtone() {
  stopRingtone()
  playRingBurst()
  ringtoneTimer = window.setInterval(() => {
    playRingBurst()
  }, 2200)
}

export function stopRingtone() {
  if (ringtoneTimer !== null) {
    window.clearInterval(ringtoneTimer)
    ringtoneTimer = null
  }
  if (vibTimer !== null) {
    window.clearInterval(vibTimer)
    vibTimer = null
  }
  for (const osc of activeNodes) {
    try {
      osc.stop()
    } catch {
      // Already stopped
    }
  }
  activeNodes = []
  safeVibrate(0)
}

export function playMessageChime() {
  // Crisp soft double-bell chime for incoming chat messages
  playTone(587.33, 0.0, 0.16, 0.18)  // D5
  playTone(880.0, 0.14, 0.26, 0.18)  // A5
  safeVibrate([120, 60, 120])
}

export function showSystemNotification(title: string, body: string, url?: string) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return
  try {
    const n = new Notification(title, {
      body,
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      tag: title,
    })
    n.onclick = () => {
      window.focus()
      if (url) window.location.href = url
      n.close()
    }
  } catch {
    // Ignore on browsers that require Service Worker for notifications
  }
}
