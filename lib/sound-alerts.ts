let audioCtx: AudioContext | null = null
let ringtoneTimer: number | null = null
let ringbackTimer: number | null = null
let activeRingbackNodes: OscillatorNode[] = []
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
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined)
    }
  }

  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('touchstart', unlock, { passive: true })
  window.addEventListener('keydown', unlock, { passive: true })
}

function runWithAudioContext(fn: (ctx: AudioContext) => void) {
  const ctx = getAudioContext()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    void ctx.resume().then(() => fn(ctx)).catch(() => undefined)
    return
  }
  fn(ctx)
}

function playTone(freq: number, startOffset: number, duration: number, volume: number) {
  runWithAudioContext((ctx) => {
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
  })
}

function playSweepTone(
  freqs: Array<[number, number]>,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
) {
  runWithAudioContext((ctx) => {
  const now = ctx.currentTime + startOffset
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = type
  if (freqs.length > 0) {
    osc.frequency.setValueAtTime(freqs[0][1], now + freqs[0][0])
    for (let i = 1; i < freqs.length; i++) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqs[i][1]), now + freqs[i][0])
    }
  }

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.018, duration * 0.25))
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + duration + 0.02)
  })
}

function playRingBurst() {
  // Classic melodic double ring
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

function playRingbackBurst() {
  runWithAudioContext((ctx) => {
  // Nada panggil (ringback) "tut..." klasik: 425 Hz + harmonik lembut 450 Hz selama 1 detik
  const now = ctx.currentTime
  const duration = 1.0
  const freqs: Array<[number, number]> = [
    [425, 0.11],
    [450, 0.05],
  ]

  for (const [freq, volume] of freqs) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now)

    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.03)
    gain.gain.setValueAtTime(volume, now + duration - 0.04)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + duration + 0.02)
    activeRingbackNodes.push(osc)
    osc.onended = () => {
      activeRingbackNodes = activeRingbackNodes.filter((n) => n !== osc)
    }
  }
  })
}

export function startRingbackTone() {
  stopRingbackTone()
  playRingbackBurst()
  ringbackTimer = window.setInterval(() => {
    playRingbackBurst()
  }, 3500)
}

export function stopRingbackTone() {
  if (ringbackTimer !== null) {
    window.clearInterval(ringbackTimer)
    ringbackTimer = null
  }
  for (const osc of activeRingbackNodes) {
    try {
      osc.stop()
    } catch {
      // Already stopped
    }
  }
  activeRingbackNodes = []
}

/**
 * Suara gelembung (bubble pop) saat mengirim pesan.
 */
export function playBubbleSendSound() {
  playSweepTone(
    [
      [0.0, 280],
      [0.055, 680],
      [0.09, 520],
    ],
    0.0,
    0.1,
    0.2,
    'sine',
  )
}

/**
 * Suara cuitan (bird chirp) untuk pesan pribadi masuk di dalam aplikasi (bukan grup/halaman).
 */
export function playChirpReceiveSound() {
  // First chirp: quick bright upward-downward whistle
  playSweepTone(
    [
      [0.0, 1400],
      [0.045, 2250],
      [0.085, 1750],
    ],
    0.0,
    0.095,
    0.16,
    'sine',
  )
  // Second chirp: higher playful "cuit!"
  playSweepTone(
    [
      [0.0, 1650],
      [0.045, 2550],
      [0.1, 2100],
    ],
    0.115,
    0.11,
    0.16,
    'sine',
  )
  safeVibrate([90, 40, 90])
}

/**
 * Suara notifikasi grup (nada ganda hangat).
 */
export function playGroupNotificationSound() {
  playTone(523.25, 0.0, 0.14, 0.18)  // C5
  playTone(659.25, 0.11, 0.16, 0.18) // E5
  playTone(783.99, 0.22, 0.24, 0.16) // G5
  safeVibrate([70, 35, 70])
}

/**
 * Suara notifikasi komentar / mention (denting lembut).
 */
export function playCommentNotificationSound() {
  playTone(880.0, 0.0, 0.12, 0.14)   // A5
  playTone(1318.51, 0.09, 0.22, 0.12) // E6
  safeVibrate([60])
}

/**
 * Suara notifikasi menerima gift (melodi ceria naik).
 */
export function playGiftNotificationSound() {
  playTone(523.25, 0.0, 0.14, 0.18)   // C5
  playTone(659.25, 0.09, 0.14, 0.18)  // E5
  playTone(783.99, 0.18, 0.16, 0.18)  // G5
  playTone(1046.5, 0.28, 0.34, 0.2)   // C6
  safeVibrate([90, 40, 90, 40, 140])
}

/**
 * Suara notifikasi deposit / penarikan saldo atau koin (nada dering konfirmasi).
 */
export function playWalletNotificationSound() {
  playTone(659.25, 0.0, 0.14, 0.2)   // E5
  playTone(830.61, 0.1, 0.14, 0.19)  // G#5
  playTone(987.77, 0.2, 0.16, 0.19)  // B5
  playTone(1318.51, 0.31, 0.34, 0.22) // E6
  safeVibrate([110, 50, 110, 50, 160])
}

/**
 * Suara notifikasi umum ("ting!").
 */
export function playNotificationSound() {
  playTone(783.99, 0.0, 0.14, 0.17)  // G5
  playTone(1046.5, 0.1, 0.26, 0.16)  // C6
  safeVibrate([80, 40, 80])
}

// Backward-compatible alias
export function playMessageChime() {
  playChirpReceiveSound()
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null
  try {
    return await navigator.serviceWorker.register('/sw.js')
  } catch {
    return null
  }
}

export type SystemNotificationOptions = {
  title: string
  body: string
  conversationId?: string
  url?: string
  tag?: string
}

export async function showSystemNotification(
  titleOrOptions: string | SystemNotificationOptions,
  bodyArg?: string,
  urlArg?: string,
) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return

  const opts: SystemNotificationOptions =
    typeof titleOrOptions === 'string'
      ? { title: titleOrOptions, body: bodyArg ?? '', url: urlArg }
      : titleOrOptions

  const targetUrl = opts.url || (opts.conversationId ? `/?chat=${encodeURIComponent(opts.conversationId)}` : '/')

  const swOptions: NotificationOptions & {
    renotify?: boolean
    vibrate?: number[]
    actions?: Array<{ action: string; title: string; type?: 'button' | 'text'; placeholder?: string }>
  } = {
    body: opts.body,
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    tag: opts.tag || opts.conversationId || opts.title,
    renotify: true,
    silent: false,
    vibrate: [120, 60, 120],
    data: {
      conversationId: opts.conversationId || '',
      url: targetUrl,
    },
    actions: opts.conversationId
      ? [
          { action: 'reply', title: 'Balas', type: 'text', placeholder: 'Balas' },
          { action: 'mark-read', title: 'Tandai sudah dibaca', type: 'button' },
          { action: 'mute', title: 'Senyapkan', type: 'button' },
        ]
      : undefined,
  }

  // Prefer Service Worker notifications so Android Chrome displays popup with Reply / Mark Read / Mute
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready.catch(() => null)
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(opts.title, swOptions)
        return
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      tag: swOptions.tag,
    })
    n.onclick = () => {
      window.focus()
      window.location.href = targetUrl
      n.close()
    }
  } catch {
    // Ignore unsupported environments
  }
}
