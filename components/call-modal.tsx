'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, RefreshCw, Video, VideoOff } from 'lucide-react'
import {
  initiateWebRTCCall,
  pollCallState,
  sendCallSignal,
  sendIceCandidatesBatch,
  updateWebRTCCallStatus,
} from '@/app/actions/webrtc'
import { SwipeUpButton } from '@/components/swipe-up-button'
import { describeMediaError } from '@/lib/media-permissions'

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
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
}

const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 640, max: 1280 },
  height: { ideal: 480, max: 720 },
  frameRate: { ideal: 24, max: 30 },
  facingMode: 'user',
}

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0')
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

export function CallModal({
  peerId,
  peerName,
  conversationId,
  callType,
  mode = 'outgoing',
  existingCallId,
  onClose,
}: CallModalProps) {
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(callType === 'video')
  const [seconds, setSeconds] = useState(0)
  const [connected, setConnected] = useState(false)
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false)
  const [status, setStatus] = useState(
    mode === 'incoming' ? 'Menghubungkan…' : 'Memanggil…',
  )
  const [mediaWarning, setMediaWarning] = useState('')
  const [retrying, setRetrying] = useState(false)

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

  const stopTracks = useCallback((stream: MediaStream | null) => {
    stream?.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {
        // Ignore
      }
    })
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
      setConnected(false)
      setStatus(finalStatus)
      cleanupPeer()
      window.setTimeout(() => {
        if (mountedRef.current) onClose()
      }, delayMs)
    },
    [cleanupPeer, onClose],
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
      recipientId: peerId,
      candidates: batch,
    }).catch(() => undefined)
  }, [peerId])

  const queueOutgoingIce = useCallback(
    (candidate: RTCIceCandidate) => {
      outgoingIceQueueRef.current.push(JSON.stringify(candidate.toJSON()))
      // Batch candidates within 120ms to cut HTTP round-trips dramatically
      if (iceFlushTimerRef.current === null) {
        iceFlushTimerRef.current = window.setTimeout(() => {
          flushOutgoingIce()
        }, 120)
      }
    },
    [flushOutgoingIce],
  )

  const acquireLocalStream = useCallback(async (): Promise<MediaStream | null> => {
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
        video: callType === 'video' ? VIDEO_CONSTRAINTS : false,
      })
    } catch (err) {
      if (callType === 'video') {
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
      setMediaWarning(describeMediaError(err, callType === 'video'))
      return null
    }
  }, [callType])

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

    // Start local media and call creation in parallel to minimize call setup delay
    const mediaPromise = acquireLocalStream()
    const callIdPromise = callIdRef.current
      ? Promise.resolve(callIdRef.current)
      : mode === 'outgoing'
        ? initiateWebRTCCall({ calleeId: peerId, conversationId, callType }).then((r) => r.callId)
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
      }
    }

    const pc = new RTCPeerConnection(RTC_CONFIG)
    pcRef.current = pc

    if (localStream) {
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream!))
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' })
      if (callType === 'video') {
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

      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream
        void remoteAudioRef.current.play().catch(() => undefined)
      }
      if (event.track.kind === 'video' && remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream
        void remoteVideoRef.current.play().catch(() => undefined)
        setHasRemoteVideo(true)
      }
    }

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState
      if (state === 'connected') {
        setConnected(true)
        setStatus('Terhubung')
      } else if (state === 'failed') {
        if (!endedRef.current) finishCallLocally('Koneksi gagal', 800)
      } else if (state === 'disconnected') {
        if (!endedRef.current) setStatus('Menghubungkan ulang…')
      }
    }

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState
      if (state === 'connected' || state === 'completed') {
        setConnected(true)
        setStatus('Terhubung')
      } else if (state === 'failed') {
        if (!endedRef.current) finishCallLocally('Koneksi terputus', 800)
      }
    }

    if (mode === 'outgoing') {
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callType === 'video',
        })
        await pc.setLocalDescription(offer)
        await sendCallSignal({
          callId: activeCallId,
          recipientId: peerId,
          signalType: 'offer',
          payload: JSON.stringify(offer),
        })
        setStatus('Memanggil…')
      } catch {
        setStatus('Gagal membuat koneksi panggilan')
      }
    } else {
      setStatus('Menghubungkan ke penelepon…')
    }

    setRetrying(false)
  }, [
    acquireLocalStream,
    callType,
    cleanupPeer,
    conversationId,
    finishCallLocally,
    flushOutgoingIce,
    mode,
    peerId,
    queueOutgoingIce,
    stopTracks,
  ])

  useEffect(() => {
    mountedRef.current = true
    endedRef.current = false
    void startSession()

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

        // Authoritative DB check: immediately stop if the other party ended/rejected/missed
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

          if (sig.signalType === 'ringing' && mode === 'outgoing' && !connected) {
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

          if (sig.signalType === 'offer' && mode === 'incoming') {
            const offer = JSON.parse(sig.payload) as RTCSessionDescriptionInit
            if (pc.signalingState === 'stable' && !remoteDescSetRef.current) {
              await pc.setRemoteDescription(new RTCSessionDescription(offer))
              remoteDescSetRef.current = true
              await flushPendingIce(pc)

              const answer = await pc.createAnswer()
              await pc.setLocalDescription(answer)
              await Promise.all([
                sendCallSignal({
                  callId: activeCallId,
                  recipientId: peerId,
                  signalType: 'answer',
                  payload: JSON.stringify(answer),
                }),
                updateWebRTCCallStatus({ callId: activeCallId, status: 'active' }).catch(() => undefined),
              ])
              setConnected(true)
              setStatus('Terhubung')
            }
          }

          if (sig.signalType === 'answer' && mode === 'outgoing') {
            const answer = JSON.parse(sig.payload) as RTCSessionDescriptionInit
            if (pc.signalingState !== 'stable') {
              await pc.setRemoteDescription(new RTCSessionDescription(answer))
              remoteDescSetRef.current = true
              await flushPendingIce(pc)
              setConnected(true)
              setStatus('Terhubung')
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

    // Fast 400ms polling with in-flight lock cuts answer & hangup delay sharply
    const poller = window.setInterval(() => {
      void pollTick()
    }, 400)

    return () => {
      mountedRef.current = false
      window.clearInterval(poller)
      cleanupPeer()
    }
  }, [cleanupPeer, finishCallLocally, flushPendingIce, mode, peerId, startSession])

  // Auto-timeout outgoing call after 45s if unanswered
  useEffect(() => {
    if (mode !== 'outgoing' || connected) return
    const timeout = window.setTimeout(() => {
      if (endedRef.current || connected) return
      const activeCallId = callIdRef.current
      if (activeCallId) {
        void Promise.allSettled([
          sendCallSignal({ callId: activeCallId, recipientId: peerId, signalType: 'hangup' }),
          updateWebRTCCallStatus({ callId: activeCallId, status: 'missed', durationSeconds: 0 }),
        ])
      }
      finishCallLocally('Tidak ada jawaban', 900)
    }, 45_000)
    return () => window.clearTimeout(timeout)
  }, [connected, finishCallLocally, mode, peerId])

  // Duration timer starts once connected
  useEffect(() => {
    if (!connected) return
    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [connected])

  function toggleMic() {
    const next = !micOn
    setMicOn(next)
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next
    })
  }

  function toggleCam() {
    const next = !camOn
    setCamOn(next)
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next
    })
  }

  async function handleHangUp() {
    if (endedRef.current) return
    endedRef.current = true
    const activeCallId = callIdRef.current
    const finalStatus = connected ? 'ended' : 'missed'
    setStatus('Mengakhiri…')
    cleanupPeer()

    if (activeCallId) {
      await Promise.allSettled([
        sendCallSignal({
          callId: activeCallId,
          recipientId: peerId,
          signalType: 'hangup',
        }),
        updateWebRTCCallStatus({
          callId: activeCallId,
          status: finalStatus,
          durationSeconds: seconds,
        }),
      ])
    }
    onClose()
  }

  const peerInitials = peerName.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'C'

  return (
    <div
      className={`hc-modal-backdrop hc-wa-call-backdrop ${callType === 'video' ? 'is-video' : 'is-voice'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Panggilan dengan ${peerName}`}
    >
      <div className={`hc-call-card hc-wa-call-card ${callType === 'video' ? 'is-video' : 'is-voice'}`}>
        <audio ref={remoteAudioRef} autoPlay playsInline />

        {callType === 'video' && (
          <div className="hc-video-preview hc-video-stage hc-wa-video-stage">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="hc-video-remote"
              style={{ opacity: hasRemoteVideo ? 1 : 0 }}
            />
            {!hasRemoteVideo && (
              <div className="hc-video-waiting">
                <div className={`hc-wa-avatar ${!connected ? 'is-ringing' : ''}`}>
                  {peerInitials}
                </div>
                <span>Menunggu video {peerName}…</span>
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="hc-video-local-pip hc-wa-pip"
            />
          </div>
        )}

        <div className="hc-wa-call-top">
          <span className="hc-call-type">
            {callType === 'video' ? 'PANGGILAN VIDEO' : 'PANGGILAN SUARA'}
          </span>
          <h2>{peerName}</h2>
          <p className="hc-call-status">
            {status}{connected ? ` · ${formatDuration(seconds)}` : ''}
          </p>
        </div>

        {callType === 'voice' && (
          <div className="hc-wa-voice-center">
            <div className={`hc-wa-avatar hc-wa-avatar-lg ${!connected ? 'is-ringing' : ''}`}>
              {peerInitials}
            </div>
          </div>
        )}

        <div className="hc-wa-call-bottom">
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

          <div className="hc-call-controls hc-wa-dock">
            <button
              type="button"
              className={`hc-circle-btn hc-wa-btn ${!micOn ? 'is-off' : ''}`}
              onClick={toggleMic}
              aria-label={micOn ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}
            >
              {micOn ? <Mic size={22} /> : <MicOff size={22} />}
            </button>
            {callType === 'video' && (
              <button
                type="button"
                className={`hc-circle-btn hc-wa-btn ${!camOn ? 'is-off' : ''}`}
                onClick={toggleCam}
                aria-label={camOn ? 'Matikan kamera' : 'Nyalakan kamera'}
              >
                {camOn ? <Video size={22} /> : <VideoOff size={22} />}
              </button>
            )}
            <SwipeUpButton
              label="Akhiri"
              ariaLabel="Akhiri panggilan"
              variant="hangup"
              size="md"
              hintText="Geser ke atas untuk mengakhiri"
              icon={<PhoneOff size={22} />}
              onTrigger={() => void handleHangUp()}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
