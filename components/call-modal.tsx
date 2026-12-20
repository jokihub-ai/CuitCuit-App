'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, RefreshCw, Video, VideoOff } from 'lucide-react'
import {
  initiateWebRTCCall,
  pollCallSignals,
  sendCallSignal,
  updateWebRTCCallStatus,
} from '@/app/actions/webrtc'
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
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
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
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const callIdRef = useRef<string | null>(existingCallId ?? null)
  const seenSignalIdsRef = useRef<Set<string>>(new Set())
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([])
  const remoteDescSetRef = useRef(false)
  const mountedRef = useRef(true)
  const endedRef = useRef(false)

  const cleanupPeer = useCallback(() => {
    try {
      pcRef.current?.close()
    } catch {
      // Ignore close error
    }
    pcRef.current = null
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    remoteDescSetRef.current = false
    pendingIceRef.current = []
  }, [])

  const finishCallLocally = useCallback(
    (finalStatus: string, delayMs = 900) => {
      if (endedRef.current) return
      endedRef.current = true
      setStatus(finalStatus)
      cleanupPeer()
      window.setTimeout(() => {
        if (mountedRef.current) onClose()
      }, delayMs)
    },
    [cleanupPeer, onClose],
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video',
      })
      return stream
    } catch (err) {
      if (callType === 'video') {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: true,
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

    // 1. Obtain local media (may be null if denied, caller can retry)
    const localStream = await acquireLocalStream()
    if (!mountedRef.current || endedRef.current) {
      localStream?.getTracks().forEach((t) => t.stop())
      return
    }
    if (localStream) {
      localStreamRef.current = localStream
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStream
      }
    }

    // 2. Ensure callId exists
    if (!callIdRef.current) {
      if (mode === 'outgoing') {
        try {
          const res = await initiateWebRTCCall({
            calleeId: peerId,
            conversationId,
            callType,
          })
          callIdRef.current = res.callId
        } catch {
          setStatus('Gagal menghubungi server')
          setRetrying(false)
          return
        }
      } else {
        setStatus('ID panggilan tidak ditemukan')
        setRetrying(false)
        return
      }
    }

    const activeCallId = callIdRef.current

    // 3. Create RTCPeerConnection
    const pc = new RTCPeerConnection(RTC_CONFIG)
    pcRef.current = pc

    if (localStream) {
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream))
    } else {
      // Still allow receiving remote media while waiting for retry
      pc.addTransceiver('audio', { direction: 'recvonly' })
      if (callType === 'video') {
        pc.addTransceiver('video', { direction: 'recvonly' })
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && !endedRef.current) {
        void sendCallSignal({
          callId: activeCallId,
          recipientId: peerId,
          signalType: 'ice',
          payload: JSON.stringify(event.candidate.toJSON()),
        }).catch(() => undefined)
      }
    }

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams
      if (!remoteStream) return
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream
        void remoteAudioRef.current.play().catch(() => undefined)
      }
      if (remoteVideoRef.current && remoteStream.getVideoTracks().length > 0) {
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
      } else if (state === 'disconnected' || state === 'failed') {
        if (!endedRef.current) setStatus('Koneksi terputus…')
      }
    }

    // 4. Caller creates & sends SDP Offer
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
  }, [acquireLocalStream, callType, cleanupPeer, conversationId, mode, peerId])

  useEffect(() => {
    mountedRef.current = true
    endedRef.current = false
    void startSession()

    // Poll signaling messages from the other party every 1.2s
    const poller = window.setInterval(async () => {
      const activeCallId = callIdRef.current
      const pc = pcRef.current
      if (!activeCallId || !pc || endedRef.current) return

      try {
        const signals = await pollCallSignals({
          callId: activeCallId,
          seenIds: Array.from(seenSignalIdsRef.current),
        })

        for (const sig of signals) {
          seenSignalIdsRef.current.add(sig.id)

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
            await pc.setRemoteDescription(new RTCSessionDescription(offer))
            remoteDescSetRef.current = true
            await flushPendingIce(pc)

            const answer = await pc.createAnswer()
            await pc.setLocalDescription(answer)
            await sendCallSignal({
              callId: activeCallId,
              recipientId: peerId,
              signalType: 'answer',
              payload: JSON.stringify(answer),
            })
            await updateWebRTCCallStatus({ callId: activeCallId, status: 'active' }).catch(() => undefined)
            setConnected(true)
            setStatus('Terhubung')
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
      }
    }, 1200)

    return () => {
      mountedRef.current = false
      window.clearInterval(poller)
      cleanupPeer()
    }
  }, [cleanupPeer, finishCallLocally, flushPendingIce, mode, peerId, startSession])

  // Call duration counter starts once connected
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
    endedRef.current = true
    const activeCallId = callIdRef.current
    cleanupPeer()
    if (activeCallId) {
      await sendCallSignal({
        callId: activeCallId,
        recipientId: peerId,
        signalType: 'hangup',
      }).catch(() => undefined)
      await updateWebRTCCallStatus({
        callId: activeCallId,
        status: connected ? 'ended' : 'missed',
        durationSeconds: seconds,
      }).catch(() => undefined)
    }
    onClose()
  }

  return (
    <div className="hc-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Panggilan dengan ${peerName}`}>
      <div className="hc-call-card">
        <span className="hc-call-type">{callType === 'video' ? 'PANGGILAN VIDEO' : 'PANGGILAN SUARA'}</span>
        <h2>{peerName}</h2>
        <p className="hc-call-status">
          {status}{connected ? ` · ${formatDuration(seconds)}` : ''}
        </p>

        {/* Remote audio plays automatically for both voice & video calls */}
        <audio ref={remoteAudioRef} autoPlay playsInline />

        {callType === 'video' && (
          <div className="hc-video-preview hc-video-stage">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="hc-video-remote"
              style={{ opacity: hasRemoteVideo ? 1 : 0 }}
            />
            {!hasRemoteVideo && (
              <div className="hc-video-waiting">
                <span>Menunggu video {peerName}…</span>
              </div>
            )}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="hc-video-local-pip"
            />
          </div>
        )}

        {mediaWarning && (
          <>
            <p className="hc-inline-warn">{mediaWarning}</p>
            <button
              type="button"
              className="hc-btn-small"
              onClick={() => void startSession()}
              disabled={retrying}
            >
              <RefreshCw size={13} /> {retrying ? 'Meminta izin…' : 'Coba Lagi'}
            </button>
          </>
        )}

        <div className="hc-call-controls">
          <button
            type="button"
            className={`hc-circle-btn ${!micOn ? 'is-off' : ''}`}
            onClick={toggleMic}
            aria-label={micOn ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}
          >
            {micOn ? <Mic size={19} /> : <MicOff size={19} />}
          </button>
          {callType === 'video' && (
            <button
              type="button"
              className={`hc-circle-btn ${!camOn ? 'is-off' : ''}`}
              onClick={toggleCam}
              aria-label={camOn ? 'Matikan kamera' : 'Nyalakan kamera'}
            >
              {camOn ? <Video size={19} /> : <VideoOff size={19} />}
            </button>
          )}
          <button
            type="button"
            className="hc-circle-btn is-hangup"
            onClick={() => void handleHangUp()}
            aria-label="Akhiri panggilan"
          >
            <PhoneOff size={19} />
          </button>
        </div>
      </div>
    </div>
  )
}
