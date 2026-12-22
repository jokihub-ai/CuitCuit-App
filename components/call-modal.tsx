'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ImagePlus, Maximize2, Mic, MicOff, Minimize2, Music, Palette, PhoneOff, RefreshCw, RotateCcw, SwitchCamera,
  Video, VideoOff, Volume2, VolumeX, X,
} from 'lucide-react'
import {
  initiateWebRTCCall,
  pollCallState,
  sendCallSignal,
  sendIceCandidatesBatch,
  updateWebRTCCallStatus,
} from '@/app/actions/webrtc'
import { SwipeUpButton } from '@/components/swipe-up-button'
import { describeMediaError } from '@/lib/media-permissions'
import { startRingbackTone, stopRingbackTone } from '@/lib/sound-alerts'
import { getPeerRbt } from '@/app/actions/rbt'

type CallModalProps = {
  peerId: string
  peerName: string
  conversationId?: string
  callType: 'voice' | 'video'
  mode?: 'outgoing' | 'incoming'
  existingCallId?: string
  onClose: () => void
}

const RTC_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 6,
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require',
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ],
}

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
}

function makeVideoConstraints(facing: 'user' | 'environment', exactFacing = false): MediaTrackConstraints {
  return {
    width: { ideal: 640 },
    height: { ideal: 480 },
    frameRate: { ideal: 24 },
    facingMode: exactFacing ? { exact: facing } : facing,
  }
}

function findVideoSender(pc: RTCPeerConnection | null): RTCRtpSender | undefined {
  if (!pc) return undefined
  const direct = pc.getSenders().find((s) => s.track?.kind === 'video')
  if (direct) return direct
  return pc.getTransceivers().find((t) => t.receiver.track?.kind === 'video')?.sender
}

function pickAlternateVideoDevice(
  devices: MediaDeviceInfo[],
  targetFacing: 'user' | 'environment',
  currentDeviceId?: string,
): MediaDeviceInfo | undefined {
  const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId)
  if (videoInputs.length === 0) return undefined

  const backRe = /back|rear|environment|belakang|wide|ultra/i
  const frontRe = /front|user|selfie|depan|facetime/i
  const preferredRe = targetFacing === 'environment' ? backRe : frontRe

  const matchingOther = videoInputs.find(
    (d) => d.deviceId !== currentDeviceId && preferredRe.test(d.label),
  )
  if (matchingOther) return matchingOther

  const anyOther = videoInputs.find((d) => d.deviceId !== currentDeviceId)
  if (anyOther) return anyOther

  return undefined
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0')
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

type VoiceWallpaper = {
  mode: 'preset' | 'custom' | 'image'
  colorA: string
  colorB: string
  imageDataUrl?: string
}

const VOICE_WP_KEY = 'cuitcuit:voice-call-wallpaper'

const VOICE_WP_PRESETS: Array<{ label: string; colorA: string; colorB: string }> = [
  { label: 'Biru Langit', colorA: '#38a3f1', colorB: '#5b6ce8' },
  { label: 'Hijau Cuit', colorA: '#0b8473', colorB: '#0f4c45' },
  { label: 'Senja Ungu', colorA: '#7c3aed', colorB: '#db2777' },
  { label: 'Gelap Malam', colorA: '#1e293b', colorB: '#090f1a' },
  { label: 'Coral Hangat', colorA: '#f97316', colorB: '#e11d48' },
  { label: 'Samudra', colorA: '#0284c7', colorB: '#0f766e' },
]

function loadVoiceWallpaper(): VoiceWallpaper {
  if (typeof window === 'undefined') {
    return { mode: 'preset', colorA: VOICE_WP_PRESETS[0].colorA, colorB: VOICE_WP_PRESETS[0].colorB }
  }
  try {
    const raw = window.localStorage.getItem(VOICE_WP_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VoiceWallpaper>
      if (parsed.mode === 'image' && typeof parsed.imageDataUrl === 'string' && parsed.imageDataUrl.startsWith('data:image/')) {
        return { mode: 'image', colorA: parsed.colorA || '#1e293b', colorB: parsed.colorB || '#090f1a', imageDataUrl: parsed.imageDataUrl }
      }
      if ((parsed.mode === 'preset' || parsed.mode === 'custom') && typeof parsed.colorA === 'string' && typeof parsed.colorB === 'string') {
        return { mode: parsed.mode, colorA: parsed.colorA, colorB: parsed.colorB }
      }
    }
  } catch {
    // Ignore invalid storage
  }
  return { mode: 'preset', colorA: VOICE_WP_PRESETS[0].colorA, colorB: VOICE_WP_PRESETS[0].colorB }
}

function saveVoiceWallpaper(wp: VoiceWallpaper) {
  try {
    window.localStorage.setItem(VOICE_WP_KEY, JSON.stringify(wp))
  } catch {
    // Ignore quota errors
  }
}

export function CallModal({
  peerId,
  peerName,
  conversationId,
  callType: initialCallType,
  mode = 'outgoing',
  existingCallId,
  onClose,
}: CallModalProps) {
  const [currentType, setCurrentType] = useState<'voice' | 'video'>(initialCallType)
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(initialCallType === 'video')
  const [speakerOn, setSpeakerOn] = useState(true)
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  const [flippingCamera, setFlippingCamera] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [connected, setConnected] = useState(false)
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false)
  const [status, setStatus] = useState(
    mode === 'incoming' ? 'Menghubungkan…' : 'Menunggu • •',
  )

  const rbtAudioRef = useRef<HTMLAudioElement>(null)
  const [peerRbt, setPeerRbt] = useState<{ title: string; audioDataUrl: string } | null>(null)
  const [peerRbtLoaded, setPeerRbtLoaded] = useState(mode !== 'outgoing')
  const [rbtPlaying, setRbtPlaying] = useState(false)

  useEffect(() => {
    if (mode !== 'outgoing' || !peerId) {
      setPeerRbtLoaded(true)
      return
    }
    let active = true
    setPeerRbtLoaded(false)
    getPeerRbt(peerId)
      .then((res) => {
        if (active) setPeerRbt(res)
      })
      .catch(() => {
        if (active) setPeerRbt(null)
      })
      .finally(() => {
        if (active) setPeerRbtLoaded(true)
      })
    return () => {
      active = false
    }
  }, [mode, peerId])

  useEffect(() => {
    const isCalling =
      mode === 'outgoing' &&
      !connected &&
      (status === 'Menunggu • •' || status === 'Memanggil…' || status === 'Berdering…')

    const audioEl = rbtAudioRef.current

    if (!isCalling) {
      stopRingbackTone()
      setRbtPlaying(false)
      if (audioEl) {
        audioEl.pause()
        audioEl.currentTime = 0
      }
      return
    }

    if (!peerRbtLoaded) {
      return
    }

    if (peerRbt?.audioDataUrl && audioEl) {
      stopRingbackTone()
      audioEl.loop = true
      audioEl.volume = 0.75
      if (audioEl.src !== peerRbt.audioDataUrl) {
        audioEl.src = peerRbt.audioDataUrl
      }
      const p = audioEl.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          setRbtPlaying(true)
        }).catch(() => {
          setRbtPlaying(false)
          startRingbackTone()
        })
      } else {
        setRbtPlaying(true)
      }
    } else {
      setRbtPlaying(false)
      startRingbackTone()
    }

    return () => {
      stopRingbackTone()
      setRbtPlaying(false)
      if (audioEl) {
        audioEl.pause()
      }
    }
  }, [mode, connected, status, peerRbt, peerRbtLoaded])
  const [mediaWarning, setMediaWarning] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false)
  const [voiceWallpaper, setVoiceWallpaper] = useState<VoiceWallpaper>(() => loadVoiceWallpaper())
  const wpFileInputRef = useRef<HTMLInputElement>(null)

  const applyWallpaper = (next: VoiceWallpaper) => {
    setVoiceWallpaper(next)
    saveVoiceWallpaper(next)
  }

  const handleWallpaperPhoto = (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) return
      const img = new Image()
      img.onload = () => {
        const maxDim = 1080
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height)
          width = Math.round(width * scale)
          height = Math.round(height * scale)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height)
          const compressed = canvas.toDataURL('image/jpeg', 0.78)
          applyWallpaper({ mode: 'image', colorA: voiceWallpaper.colorA, colorB: voiceWallpaper.colorB, imageDataUrl: compressed })
        } else {
          applyWallpaper({ mode: 'image', colorA: voiceWallpaper.colorA, colorB: voiceWallpaper.colorB, imageDataUrl: dataUrl })
        }
      }
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
  }


  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)

  const localStreamRef = useRef<MediaStream | null>(null)
  const remoteStreamRef = useRef<MediaStream | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const callIdRef = useRef<string | null>(existingCallId ?? null)
  const seenSignalIdsRef = useRef<Set<string>>(new Set())
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])
  const outgoingIceQueueRef = useRef<string[]>([])
  const iceFlushTimerRef = useRef<number | null>(null)
  const remoteDescSetRef = useRef(false)
  const pollInFlightRef = useRef(false)
  const mountedRef = useRef(true)
  const endedRef = useRef(false)
  const connectedRef = useRef(false)
  const onCloseRef = useRef(onClose)
  const peerIdRef = useRef(peerId)
  const modeRef = useRef(mode)
  const conversationIdRef = useRef(conversationId)
  const initialCallTypeRef = useRef(initialCallType)
  const pollTickRef = useRef<(() => Promise<void>) | null>(null)
  const flippingCameraRef = useRef(false)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    connectedRef.current = connected
  }, [connected])

  const isVideo = currentType === 'video'
  const isDefaultVoiceTheme =
    !isVideo &&
    voiceWallpaper.mode === 'preset' &&
    voiceWallpaper.colorA === VOICE_WP_PRESETS[0].colorA &&
    voiceWallpaper.colorB === VOICE_WP_PRESETS[0].colorB

  const voiceCardStyle = !isVideo
    ? voiceWallpaper.mode === 'image' && voiceWallpaper.imageDataUrl
      ? {
          backgroundImage: `linear-gradient(180deg, rgba(10, 18, 28, 0.35) 0%, rgba(10, 18, 28, 0.58) 100%), url(${voiceWallpaper.imageDataUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {
          background: `linear-gradient(160deg, ${voiceWallpaper.colorA} 0%, ${voiceWallpaper.colorB} 100%)`,
        }
    : undefined

  const stopTracks = useCallback((stream: MediaStream | null) => {
    stream?.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {
        // Ignore
      }
    })
  }, [])

  const attachRemoteMedia = useCallback((stream: MediaStream) => {
    if (remoteAudioRef.current) {
      if (remoteAudioRef.current.srcObject !== stream) {
        remoteAudioRef.current.srcObject = stream
      }
      void remoteAudioRef.current.play().catch(() => undefined)
    }
    const videoTracks = stream.getVideoTracks()
    const liveVideo = videoTracks.some((t) => t.readyState === 'live')
    if (liveVideo && remoteVideoRef.current) {
      if (remoteVideoRef.current.srcObject !== stream) {
        remoteVideoRef.current.srcObject = stream
      }
      void remoteVideoRef.current.play().catch(() => undefined)
    }
  }, [])

  const cleanupPeer = useCallback(() => {
    if (iceFlushTimerRef.current !== null) {
      window.clearTimeout(iceFlushTimerRef.current)
      iceFlushTimerRef.current = null
    }
    outgoingIceQueueRef.current = []
    if (pcRef.current) {
      pcRef.current.onicecandidate = null
      pcRef.current.ontrack = null
      pcRef.current.onconnectionstatechange = null
      pcRef.current.oniceconnectionstatechange = null
      try {
        pcRef.current.close()
      } catch {
        // Ignore close error
      }
      pcRef.current = null
    }
    stopTracks(localStreamRef.current)
    localStreamRef.current = null
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null
    if (localVideoRef.current) localVideoRef.current.srcObject = null
    remoteStreamRef.current = null
    remoteDescSetRef.current = false
    pendingIceRef.current = []
  }, [stopTracks])

  const finishCallLocally = useCallback(
    (finalStatus: string, delayMs = 600) => {
      if (endedRef.current) return
      endedRef.current = true
      connectedRef.current = false
      setConnected(false)
      setStatus(finalStatus)
      cleanupPeer()
      window.setTimeout(() => {
        if (mountedRef.current) onCloseRef.current()
      }, delayMs)
    },
    [cleanupPeer],
  )

  const flushOutgoingIce = useCallback(() => {
    if (iceFlushTimerRef.current !== null) {
      window.clearTimeout(iceFlushTimerRef.current)
      iceFlushTimerRef.current = null
    }
    const callId = callIdRef.current
    if (!callId || endedRef.current || outgoingIceQueueRef.current.length === 0) return
    const batch = outgoingIceQueueRef.current.splice(0, outgoingIceQueueRef.current.length)
    void sendIceCandidatesBatch({
      callId,
      recipientId: peerIdRef.current,
      candidates: batch,
    }).catch(() => undefined)
  }, [])

  const queueOutgoingIce = useCallback(
    (candidate: RTCIceCandidate) => {
      outgoingIceQueueRef.current.push(JSON.stringify(candidate.toJSON()))
      if (iceFlushTimerRef.current === null) {
        iceFlushTimerRef.current = window.setTimeout(() => {
          flushOutgoingIce()
        }, 50)
      }
    },
    [flushOutgoingIce],
  )

  const acquireLocalStream = useCallback(async (wantVideo: boolean): Promise<MediaStream | null> => {
    setMediaWarning('')

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setMediaWarning('Akses mikrofon/kamera memerlukan koneksi HTTPS yang aman.')
      return null
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaWarning('Browser atau perangkat tidak mendukung akses mikrofon/kamera.')
      return null
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: AUDIO_CONSTRAINTS,
        video: wantVideo ? makeVideoConstraints('user') : false,
      })
    } catch (err) {
      if (wantVideo) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: AUDIO_CONSTRAINTS,
            video: false,
          })
          setMediaWarning('Kamera tidak dapat diakses. Panggilan dilanjutkan dengan suara saja.')
          setCamOn(false)
          return audioOnly
        } catch {
          // Fall through
        }
      }
      setMediaWarning(describeMediaError(err, wantVideo))
      return null
    }
  }, [])

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!remoteDescSetRef.current) return
    const queued = pendingIceRef.current.splice(0, pendingIceRef.current.length)
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate))
      } catch {
        // Ignore stale candidate
      }
    }
  }, [])

  const startSession = useCallback(async () => {
    if (endedRef.current) return
    setRetrying(true)
    cleanupPeer()
    seenSignalIdsRef.current.clear()
    setHasRemoteVideo(false)
    connectedRef.current = false
    setConnected(false)

    const wantVideo = initialCallTypeRef.current === 'video'
    const currentMode = modeRef.current

    const mediaPromise = acquireLocalStream(wantVideo)
    const callIdPromise = callIdRef.current
      ? Promise.resolve(callIdRef.current)
      : currentMode === 'outgoing'
        ? initiateWebRTCCall({
            calleeId: peerIdRef.current,
            conversationId: conversationIdRef.current,
            callType: initialCallTypeRef.current,
          }).then((r) => r.callId)
        : Promise.reject(new Error('missing-call-id'))

    let localStream: MediaStream | null = null
    let activeCallId: string | null = null

    try {
      const [stream, id] = await Promise.all([mediaPromise, callIdPromise])
      localStream = stream
      activeCallId = id
    } catch {
      const stream = await mediaPromise.catch(() => null)
      stopTracks(stream)
      if (!mountedRef.current || endedRef.current) return
      setStatus('Gagal menghubungi server')
      setRetrying(false)
      return
    }

    if (!mountedRef.current || endedRef.current) {
      stopTracks(localStream)
      return
    }

    callIdRef.current = activeCallId

    if (localStream) {
      localStreamRef.current = localStream
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStream
        void localVideoRef.current.play().catch(() => undefined)
      }
    }

    const pc = new RTCPeerConnection(RTC_CONFIG)
    pcRef.current = pc

    if (localStream) {
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream!))
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' })
      if (wantVideo) {
        pc.addTransceiver('video', { direction: 'recvonly' })
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && !endedRef.current) {
        queueOutgoingIce(event.candidate)
      } else if (!event.candidate) {
        flushOutgoingIce()
      }
    }

    pc.ontrack = (event) => {
      if (!remoteStreamRef.current) {
        remoteStreamRef.current = event.streams?.[0] ?? new MediaStream()
      }
      const remoteStream = remoteStreamRef.current
      if (!remoteStream.getTracks().includes(event.track)) {
        remoteStream.addTrack(event.track)
      }

      if (event.track.kind === 'video') {
        const markVideoLive = () => {
          if (!mountedRef.current || endedRef.current) return
          setHasRemoteVideo(true)
          setCurrentType('video')
          attachRemoteMedia(remoteStream)
        }
        event.track.onunmute = markVideoLive
        event.track.onended = () => {
          if (!mountedRef.current) return
          const stillHasLive = remoteStream.getVideoTracks().some((t) => t.readyState === 'live')
          if (!stillHasLive) setHasRemoteVideo(false)
        }
        if (!event.track.muted && event.track.readyState === 'live') {
          markVideoLive()
        } else {
          attachRemoteMedia(remoteStream)
        }
      } else {
        attachRemoteMedia(remoteStream)
      }
    }

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState
      if (state === 'connected') {
        connectedRef.current = true
        setConnected(true)
        setStatus('Terhubung')
        if (remoteStreamRef.current) attachRemoteMedia(remoteStreamRef.current)
      } else if (state === 'failed') {
        if (!endedRef.current) finishCallLocally('Koneksi gagal', 800)
      } else if (state === 'disconnected') {
        if (!endedRef.current) setStatus('Menghubungkan ulang…')
      }
    }

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState
      if (state === 'connected' || state === 'completed') {
        connectedRef.current = true
        setConnected(true)
        setStatus('Terhubung')
        if (remoteStreamRef.current) attachRemoteMedia(remoteStreamRef.current)
      } else if (state === 'failed') {
        if (!endedRef.current) finishCallLocally('Koneksi terputus', 800)
      }
    }

    if (currentMode === 'outgoing') {
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: wantVideo,
        })
        await pc.setLocalDescription(offer)
        await sendCallSignal({
          callId: activeCallId,
          recipientId: peerIdRef.current,
          signalType: 'offer',
          payload: JSON.stringify(offer),
        })
        setStatus('Memanggil…')
      } catch {
        setStatus('Gagal membuat koneksi panggilan')
      }
    } else {
      setStatus('Menghubungkan…')
    }

    setRetrying(false)
    // Poll immediately instead of waiting for the first interval tick
    if (pollTickRef.current) {
      void pollTickRef.current()
    }
  }, [
    acquireLocalStream,
    attachRemoteMedia,
    cleanupPeer,
    finishCallLocally,
    flushOutgoingIce,
    queueOutgoingIce,
    stopTracks,
  ])

  useEffect(() => {
    mountedRef.current = true
    endedRef.current = false

    const pollTick = async () => {
      const activeCallId = callIdRef.current
      const pc = pcRef.current
      if (!activeCallId || !pc || endedRef.current || pollInFlightRef.current) return

      pollInFlightRef.current = true
      try {
        const state = await pollCallState({
          callId: activeCallId,
          seenIds: Array.from(seenSignalIdsRef.current),
        })

        if (state.callStatus === 'rejected') {
          finishCallLocally('Panggilan ditolak')
          return
        }
        if (state.callStatus === 'ended' || state.callStatus === 'missed') {
          finishCallLocally('Panggilan berakhir')
          return
        }

        for (const sig of state.signals) {
          seenSignalIdsRef.current.add(sig.id)

          if (sig.signalType === 'ringing' && modeRef.current === 'outgoing' && !connectedRef.current) {
            setStatus('Berdering…')
            continue
          }

          if (sig.signalType === 'reject') {
            finishCallLocally('Panggilan ditolak')
            return
          }

          if (sig.signalType === 'hangup') {
            finishCallLocally('Panggilan berakhir')
            return
          }

          if (sig.signalType === 'offer') {
            const offer = JSON.parse(sig.payload) as RTCSessionDescriptionInit
            if (pc.signalingState === 'stable') {
              await pc.setRemoteDescription(new RTCSessionDescription(offer))
              remoteDescSetRef.current = true
              await flushPendingIce(pc)

              const answer = await pc.createAnswer()
              await pc.setLocalDescription(answer)
              await Promise.all([
                sendCallSignal({
                  callId: activeCallId,
                  recipientId: peerIdRef.current,
                  signalType: 'answer',
                  payload: JSON.stringify(answer),
                }),
                updateWebRTCCallStatus({ callId: activeCallId, status: 'active' }).catch(() => undefined),
              ])
              if (!connectedRef.current) setStatus('Menghubungkan…')
            }
          }

          if (sig.signalType === 'answer') {
            const answer = JSON.parse(sig.payload) as RTCSessionDescriptionInit
            if (pc.signalingState === 'have-local-offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(answer))
              remoteDescSetRef.current = true
              await flushPendingIce(pc)
              if (!connectedRef.current) setStatus('Menghubungkan…')
            }
          }

          if (sig.signalType === 'ice' && sig.payload) {
            const candidate = JSON.parse(sig.payload) as RTCIceCandidateInit
            if (remoteDescSetRef.current) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate))
              } catch {
                // Ignore stale ICE
              }
            } else {
              pendingIceRef.current.push(candidate)
            }
          }
        }
      } catch {
        // Ignore transient poll error
      } finally {
        pollInFlightRef.current = false
      }
    }

    pollTickRef.current = pollTick
    void startSession()

    const poller = window.setInterval(() => {
      void pollTick()
    }, 250)

    return () => {
      mountedRef.current = false
      pollTickRef.current = null
      window.clearInterval(poller)
      cleanupPeer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-timeout unanswered outgoing calls after 45s
  useEffect(() => {
    if (mode !== 'outgoing' || connected) return
    const timeout = window.setTimeout(() => {
      if (endedRef.current || connectedRef.current) return
      const activeCallId = callIdRef.current
      if (activeCallId) {
        void Promise.allSettled([
          sendCallSignal({ callId: activeCallId, recipientId: peerIdRef.current, signalType: 'hangup' }),
          updateWebRTCCallStatus({ callId: activeCallId, status: 'missed', durationSeconds: 0 }),
        ])
      }
      finishCallLocally('Tidak ada jawaban', 900)
    }, 45_000)
    return () => window.clearTimeout(timeout)
  }, [connected, finishCallLocally, mode])

  useEffect(() => {
    if (!connected) return
    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [connected])

  // Sync local & remote video refs whenever video mode or PiP layout switches
  useEffect(() => {
    if (isVideo && localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current
      }
      void localVideoRef.current.play().catch(() => undefined)
    }
    if (isVideo && remoteVideoRef.current && remoteStreamRef.current) {
      if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current
      }
      void remoteVideoRef.current.play().catch(() => undefined)
    }
  }, [isVideo, camOn, hasRemoteVideo])

  function toggleMic() {
    const next = !micOn
    setMicOn(next)
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next
    })
  }

  function toggleSpeaker() {
    const next = !speakerOn
    setSpeakerOn(next)
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !next
    }
  }

  async function renegotiateOffer() {
    const pc = pcRef.current
    const activeCallId = callIdRef.current
    if (!pc || !activeCallId || endedRef.current) return
    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await sendCallSignal({
        callId: activeCallId,
        recipientId: peerIdRef.current,
        signalType: 'offer',
        payload: JSON.stringify(offer),
      })
    } catch {
      // Ignore renegotiation error
    }
  }

  async function acquireCameraStream(
    targetFacing: 'user' | 'environment',
    currentDeviceId?: string,
  ): Promise<MediaStream | null> {
    if (!navigator.mediaDevices?.getUserMedia) return null

    // 1. Try exact facingMode with preferred constraints
    const attempts: MediaTrackConstraints[] = [
      makeVideoConstraints(targetFacing, true),
      { facingMode: { exact: targetFacing } },
    ]

    for (const video of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false })
        const [track] = stream.getVideoTracks()
        if (track) {
          const newDeviceId = track.getSettings().deviceId
          if (!currentDeviceId || !newDeviceId || newDeviceId !== currentDeviceId) {
            return stream
          }
          // Got the same camera back; stop it and try deviceId enumeration
          stream.getTracks().forEach((t) => t.stop())
        }
      } catch {
        // Try next strategy
      }
    }

    // 2. Fallback: pick an explicit alternate videoinput deviceId
    if (navigator.mediaDevices.enumerateDevices) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        const targetDevice = pickAlternateVideoDevice(devices, targetFacing, currentDeviceId)
        if (targetDevice?.deviceId) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: targetDevice.deviceId } },
            audio: false,
          })
          if (stream.getVideoTracks().length > 0) return stream
        }
      } catch {
        // Try final non-exact facingMode fallback
      }
    }

    // 3. Final fallback: ideal facingMode
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: targetFacing },
        audio: false,
      })
      if (stream.getVideoTracks().length > 0) return stream
    } catch {
      // Exhausted all camera switch strategies
    }

    return null
  }

  async function attachLocalVideoTrack(videoTrack: MediaStreamTrack) {
    if (!localStreamRef.current) {
      localStreamRef.current = new MediaStream()
    }
    localStreamRef.current.getVideoTracks().forEach((t) => {
      if (t !== videoTrack) {
        localStreamRef.current?.removeTrack(t)
        t.stop()
      }
    })
    if (!localStreamRef.current.getVideoTracks().includes(videoTrack)) {
      localStreamRef.current.addTrack(videoTrack)
    }

    const pc = pcRef.current
    if (pc) {
      const sender = findVideoSender(pc)
      if (sender) {
        await sender.replaceTrack(videoTrack)
      } else {
        pc.addTrack(videoTrack, localStreamRef.current)
        await renegotiateOffer()
      }
    }

    if (localVideoRef.current) {
      // Fresh MediaStream ensures mobile browsers (iOS Safari / Android Chrome) re-bind the new track
      localVideoRef.current.srcObject = new MediaStream([videoTrack])
      void localVideoRef.current.play().catch(() => undefined)
    }
  }

  async function toggleCamOrUpgrade() {
    const existingVideoTracks = localStreamRef.current?.getVideoTracks() ?? []
    const needsCamera = !isVideo || existingVideoTracks.length === 0

    if (needsCamera) {
      setCurrentType('video')
      setCamOn(true)
      setMediaWarning('')
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: makeVideoConstraints(facing),
          audio: false,
        })
        const [videoTrack] = camStream.getVideoTracks()
        if (videoTrack) {
          await attachLocalVideoTrack(videoTrack)
        }
      } catch (err) {
        setCamOn(false)
        setMediaWarning(describeMediaError(err, true))
      }
      return
    }

    const next = !camOn
    setCamOn(next)
    existingVideoTracks.forEach((t) => {
      t.enabled = next
    })
  }

  async function flipCamera() {
    if (flippingCameraRef.current || !navigator.mediaDevices?.getUserMedia) return
    flippingCameraRef.current = true
    setFlippingCamera(true)
    setMediaWarning('')

    const prevFacing = facing
    const nextFacing: 'user' | 'environment' = prevFacing === 'user' ? 'environment' : 'user'
    const currentVideoTracks = localStreamRef.current?.getVideoTracks() ?? []
    const prevSettings = currentVideoTracks[0]?.getSettings()
    const prevDeviceId = prevSettings?.deviceId

    // Stop active camera tracks first so mobile devices release the lens before opening the other one
    currentVideoTracks.forEach((t) => {
      localStreamRef.current?.removeTrack(t)
      t.stop()
    })

    try {
      const newStream = await acquireCameraStream(nextFacing, prevDeviceId)
      const [newTrack] = newStream?.getVideoTracks() ?? []

      if (!newTrack) {
        // Restore previous camera so user is not left with a blank screen
        const restoreStream = prevDeviceId
          ? await navigator.mediaDevices
              .getUserMedia({ video: { deviceId: { exact: prevDeviceId } }, audio: false })
              .catch(() => null)
          : await acquireCameraStream(prevFacing)
        const [restoredTrack] = restoreStream?.getVideoTracks() ?? []
        if (restoredTrack) {
          restoredTrack.enabled = camOn
          await attachLocalVideoTrack(restoredTrack)
        }
        setMediaWarning('Kamera lain tidak tersedia atau tidak dapat dibuka di perangkat ini.')
        return
      }

      newTrack.enabled = camOn
      const actualFacing = newTrack.getSettings().facingMode
      const resolvedFacing: 'user' | 'environment' =
        actualFacing === 'environment' || actualFacing === 'user' ? actualFacing : nextFacing
      setFacing(resolvedFacing)
      await attachLocalVideoTrack(newTrack)
    } catch (err) {
      setMediaWarning(describeMediaError(err, true))
    } finally {
      flippingCameraRef.current = false
      setFlippingCamera(false)
    }
  }

  async function handleHangUp() {
    if (endedRef.current) return
    endedRef.current = true
    const activeCallId = callIdRef.current
    const finalStatus = connectedRef.current ? 'ended' : 'missed'
    setStatus('Mengakhiri…')
    cleanupPeer()

    if (activeCallId) {
      await Promise.allSettled([
        sendCallSignal({
          callId: activeCallId,
          recipientId: peerIdRef.current,
          signalType: 'hangup',
        }),
        updateWebRTCCallStatus({
          callId: activeCallId,
          status: finalStatus,
          durationSeconds: seconds,
        }),
      ])
    }
    onCloseRef.current()
  }

  const peerInitials =
    peerName.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'C'

  return (
    <>
    {minimized && (
      <div className="hc-call-mini-bar" role="region" aria-label={`Panggilan aktif dengan ${peerName}`}>
        <button
          type="button"
          className="hc-call-mini-info"
          onClick={() => setMinimized(false)}
          aria-label="Kembali ke layar penuh panggilan"
        >
          <span className={`hc-call-mini-dot ${connected ? 'is-live' : ''}`} />
          <span className="hc-call-mini-text">
            <strong>{peerName}</strong>
            <span>{connected ? formatDuration(seconds) : status}</span>
          </span>
        </button>
        <div className="hc-call-mini-actions">
          <button
            type="button"
            className="hc-call-mini-btn"
            onClick={toggleMic}
            aria-label={micOn ? 'Senyapkan' : 'Aktifkan mikrofon'}
          >
            {micOn ? <Mic size={16} /> : <MicOff size={16} />}
          </button>
          <button
            type="button"
            className="hc-call-mini-btn"
            onClick={() => setMinimized(false)}
            aria-label="Perbesar panggilan"
          >
            <Maximize2 size={16} />
          </button>
          <button
            type="button"
            className="hc-call-mini-btn is-hangup"
            onClick={() => void handleHangUp()}
            aria-label="Akhiri panggilan"
          >
            <PhoneOff size={16} />
          </button>
        </div>
      </div>
    )}
    <div
      className={`hc-modal-backdrop hc-ref-backdrop ${isVideo ? 'is-video' : 'is-voice'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Panggilan dengan ${peerName}`}
      style={minimized ? { display: 'none' } : undefined}
    >
      <div className={`hc-ref-card ${isVideo ? 'is-video' : 'is-voice'}`} style={voiceCardStyle}>
        <audio ref={remoteAudioRef} autoPlay playsInline />
        <audio ref={rbtAudioRef} loop preload="auto" style={{ display: 'none' }} />

        {isDefaultVoiceTheme && (
          <div className="hc-voice-bubbles" aria-hidden="true">
            <span className="hc-voice-bubble b1"><img src="/celoteh-logo.png" alt="" /></span>
            <span className="hc-voice-bubble b2"><img src="/celoteh-logo.png" alt="" /></span>
            <span className="hc-voice-bubble b3"><img src="/celoteh-logo.png" alt="" /></span>
            <span className="hc-voice-bubble b4"><img src="/celoteh-logo.png" alt="" /></span>
            <span className="hc-voice-bubble b5"><img src="/celoteh-logo.png" alt="" /></span>
          </div>
        )}

        {isVideo && (
          <div className="hc-ref-video-stage">
            {/* Remote video is muted so remoteAudioRef handles audio cleanly without autoplay block/echo */}
            <video
              ref={remoteVideoRef}
              autoPlay
              muted
              playsInline
              className="hc-ref-video-full"
              style={{ opacity: hasRemoteVideo ? 1 : 0 }}
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={hasRemoteVideo ? 'hc-ref-pip' : 'hc-ref-video-full'}
              style={{
                transform: facing === 'user' ? 'scaleX(-1)' : 'none',
                opacity: camOn ? 1 : 0.15,
              }}
            />
            <div className="hc-ref-video-scrim-top" />
            <div className="hc-ref-video-scrim-bottom" />
          </div>
        )}

        {/* Top header bar */}
        <div className="hc-ref-top">
          <button
            type="button"
            className="hc-ref-top-icon is-left"
            onClick={() => setMinimized(true)}
            aria-label="Perkecil panggilan"
          >
            <Minimize2 size={22} />
          </button>

          {isVideo ? (
            <div className="hc-ref-video-header">
              <h2>{peerName}</h2>
              <p>{status}{connected ? ` · ${formatDuration(seconds)}` : ''}</p>
            </div>
          ) : null}

          {isVideo ? (
            <button
              type="button"
              className="hc-ref-top-icon is-right"
              onClick={toggleSpeaker}
              aria-label={speakerOn ? 'Matikan pengeras suara' : 'Nyalakan pengeras suara'}
            >
              {speakerOn ? <Volume2 size={22} /> : <VolumeX size={22} />}
            </button>
          ) : (
            <button
              type="button"
              className="hc-ref-top-icon is-right"
              onClick={() => setShowWallpaperPicker((v) => !v)}
              aria-label="Sesuaikan wallpaper panggilan"
              title="Ganti warna atau foto wallpaper"
            >
              <Palette size={21} />
            </button>
          )}
        </div>

        {/* Center hero for Voice Call */}
        {!isVideo && (
          <div className="hc-ref-voice-hero">
            <div className={`hc-ref-voice-avatar ${!connected ? 'is-ringing' : ''}`}>
              <span>{peerInitials}</span>
            </div>
            <h2>{peerName}</h2>
            <p>{status}{connected ? ` · ${formatDuration(seconds)}` : ''}</p>
          </div>
        )}

        {/* Voice Call Wallpaper Picker Popup */}
        {!isVideo && showWallpaperPicker && (
          <div className="hc-call-wp-backdrop" onClick={() => setShowWallpaperPicker(false)}>
            <div className="hc-call-wp-sheet" role="dialog" aria-label="Wallpaper panggilan suara" onClick={(e) => e.stopPropagation()}>
              <div className="hc-call-wp-head">
                <strong>Wallpaper Panggilan</strong>
                <button type="button" className="hc-call-wp-close" onClick={() => setShowWallpaperPicker(false)} aria-label="Tutup">
                  <X size={16} />
                </button>
              </div>
              <div className="hc-call-wp-presets">
                {VOICE_WP_PRESETS.map((preset) => {
                  const active = voiceWallpaper.mode === 'preset' && voiceWallpaper.colorA === preset.colorA && voiceWallpaper.colorB === preset.colorB
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      className={`hc-call-wp-swatch ${active ? 'is-active' : ''}`}
                      title={preset.label}
                      aria-label={preset.label}
                      style={{ background: `linear-gradient(155deg, ${preset.colorA}, ${preset.colorB})` }}
                      onClick={() => applyWallpaper({ mode: 'preset', colorA: preset.colorA, colorB: preset.colorB })}
                    />
                  )
                })}
              </div>
              <div className="hc-call-wp-colors">
                <label>
                  <span>Warna Atas</span>
                  <input
                    type="color"
                    value={voiceWallpaper.colorA}
                    onChange={(e) => applyWallpaper({ mode: 'custom', colorA: e.target.value, colorB: voiceWallpaper.colorB })}
                  />
                </label>
                <label>
                  <span>Warna Bawah</span>
                  <input
                    type="color"
                    value={voiceWallpaper.colorB}
                    onChange={(e) => applyWallpaper({ mode: 'custom', colorA: voiceWallpaper.colorA, colorB: e.target.value })}
                  />
                </label>
              </div>
              <div className="hc-call-wp-actions">
                <input
                  ref={wpFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="file-input-hidden"
                  onChange={(e) => {
                    handleWallpaperPhoto(e.target.files?.[0] ?? null)
                    if (wpFileInputRef.current) wpFileInputRef.current.value = ''
                  }}
                />
                <button type="button" className="hc-call-wp-btn is-primary" onClick={() => wpFileInputRef.current?.click()}>
                  <ImagePlus size={15} /> Ganti Foto
                </button>
                <button
                  type="button"
                  className="hc-call-wp-btn"
                  onClick={() => applyWallpaper({ mode: 'preset', colorA: VOICE_WP_PRESETS[0].colorA, colorB: VOICE_WP_PRESETS[0].colorB })}
                >
                  <RotateCcw size={14} /> Reset
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom 4-button labeled row */}
        <div className="hc-ref-bottom">
          {mediaWarning && (
            <div className="hc-wa-warn-box">
              <p className="hc-inline-warn">{mediaWarning}</p>
              <button
                type="button"
                className="hc-btn-small"
                onClick={() => void startSession()}
                disabled={retrying}
              >
                <RefreshCw size={13} /> {retrying ? 'Meminta izin…' : 'Coba Lagi'}
              </button>
            </div>
          )}

          <div className="hc-ref-controls-row">
            {isVideo ? (
              <div className="hc-ref-ctrl-col">
                <button
                  type="button"
                  className="hc-ref-btn is-white"
                  onClick={() => void flipCamera()}
                  disabled={flippingCamera}
                  aria-busy={flippingCamera}
                  aria-label="Balik kamera"
                >
                  <SwitchCamera size={24} />
                </button>
                <span>Balik</span>
              </div>
            ) : (
              <div className="hc-ref-ctrl-col">
                <button
                  type="button"
                  className={`hc-ref-btn ${speakerOn ? 'is-cyan' : 'is-glass'}`}
                  onClick={toggleSpeaker}
                  aria-label="Pengeras suara"
                >
                  {speakerOn ? <Volume2 size={24} /> : <VolumeX size={24} />}
                </button>
                <span>Pengeras</span>
              </div>
            )}

            <div className="hc-ref-ctrl-col">
              <button
                type="button"
                className={`hc-ref-btn ${isVideo ? (camOn ? 'is-glass' : 'is-white') : 'is-white'}`}
                onClick={() => void toggleCamOrUpgrade()}
                aria-label={isVideo ? 'Stop Video' : 'Mulai Video'}
              >
                {isVideo ? (camOn ? <Video size={24} /> : <VideoOff size={24} />) : <VideoOff size={24} />}
              </button>
              <span>{isVideo ? (camOn ? 'Stop Video' : 'Mulai Video') : 'Mulai Video'}</span>
            </div>

            <div className="hc-ref-ctrl-col">
              <button
                type="button"
                className={`hc-ref-btn ${micOn ? 'is-glass' : 'is-white'}`}
                onClick={toggleMic}
                aria-label={micOn ? 'Senyapkan' : 'Aktifkan mikrofon'}
              >
                {micOn ? <Mic size={24} /> : <MicOff size={24} />}
              </button>
              <span>{micOn ? 'Senyapkan' : 'Suara Off'}</span>
            </div>

            <div className="hc-ref-ctrl-col">
              <SwipeUpButton
                label="Tutup"
                ariaLabel="Akhiri panggilan"
                variant="hangup"
                size="md"
                hintText="Geser ke atas untuk menutup"
                icon={<PhoneOff size={24} />}
                onTrigger={() => void handleHangUp()}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  )
}
