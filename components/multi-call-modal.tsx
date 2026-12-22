'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, RefreshCw, Users, Video, VideoOff } from 'lucide-react'
import {
  getMultiCallParticipants,
  initiateMultiWebRTCCall,
  pollMultiCallSignals,
  sendCallSignal,
  sendIceCandidatesBatch,
  updateMultiCallMemberStatus,
  type MultiCallParticipant,
} from '@/app/actions/webrtc'
import { describeMediaError } from '@/lib/media-permissions'
import { startRingbackTone, stopRingbackTone, unlockAudioAlerts } from '@/lib/sound-alerts'

type MultiCallModalProps = {
  currentUserId: string
  callType: 'voice' | 'video'
  mode: 'outgoing' | 'incoming'
  calleeIds?: string[]
  existingRoomId?: string
  initialParticipants?: MultiCallParticipant[]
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
  width: { ideal: 480, max: 960 },
  height: { ideal: 360, max: 720 },
  frameRate: { ideal: 20, max: 24 },
  facingMode: 'user',
}

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'C'
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0')
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

function RemoteMediaTile({
  name,
  image,
  stream,
  callType,
  connected,
}: {
  name: string
  image: string | null
  stream: MediaStream | null
  callType: 'voice' | 'video'
  connected: boolean
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const hasVideo = Boolean(stream && stream.getVideoTracks().length > 0)

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream
      if (stream) void videoRef.current.play().catch(() => undefined)
    }
    if (audioRef.current) {
      audioRef.current.srcObject = stream
      if (stream) void audioRef.current.play().catch(() => undefined)
    }
  }, [stream, hasVideo])

  return (
    <div className="hc-multi-tile">
      <audio ref={audioRef} autoPlay playsInline />
      {callType === 'video' && hasVideo ? (
        <video ref={videoRef} autoPlay playsInline className="hc-multi-video" />
      ) : (
        <div className="hc-multi-avatar-wrap">
          <div className={`hc-wa-avatar ${!connected ? 'is-ringing' : ''}`}>
            {image ? <img src={image} alt={name} /> : initials(name)}
          </div>
          <span className="hc-multi-status">{connected ? 'Terhubung' : 'Memanggil…'}</span>
        </div>
      )}
      <span className="hc-multi-label">{name}</span>
    </div>
  )
}

export function MultiCallModal({
  currentUserId,
  callType,
  mode,
  calleeIds = [],
  existingRoomId,
  initialParticipants = [],
  onClose,
}: MultiCallModalProps) {
  const [participants, setParticipants] = useState<MultiCallParticipant[]>(initialParticipants)
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({})
  const [peerConnected, setPeerConnected] = useState<Record<string, boolean>>({})
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(callType === 'video')
  const [seconds, setSeconds] = useState(0)
  const [status, setStatus] = useState(mode === 'incoming' ? 'Menghubungkan…' : 'Memanggil…')
  const [mediaWarning, setMediaWarning] = useState('')
  const [retrying, setRetrying] = useState(false)

  const localVideoRef = useRef<HTMLVideoElement>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const roomIdRef = useRef<string | null>(existingRoomId ?? null)
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map())
  const remoteDescSetRef = useRef<Map<string, boolean>>(new Map())
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map())
  const outgoingIceRef = useRef<Map<string, string[]>>(new Map())
  const iceFlushTimerRef = useRef<number | null>(null)
  const seenIdsRef = useRef<Set<string>>(new Set())
  const pollInFlightRef = useRef(false)
  const mountedRef = useRef(true)
  const endedRef = useRef(false)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const connectedCount = Object.values(peerConnected).filter(Boolean).length

  useEffect(() => {
    unlockAudioAlerts()
    const isCalling = mode === 'outgoing' && connectedCount === 0 && !endedRef.current && status === 'Memanggil…'
    if (isCalling) {
      startRingbackTone()
    } else {
      stopRingbackTone()
    }
    return () => {
      stopRingbackTone()
    }
  }, [mode, connectedCount, status])

  const cleanupAll = useCallback(() => {
    stopRingbackTone()
    if (iceFlushTimerRef.current !== null) {
      window.clearTimeout(iceFlushTimerRef.current)
      iceFlushTimerRef.current = null
    }
    outgoingIceRef.current.clear()
    for (const pc of pcsRef.current.values()) {
      pc.onicecandidate = null
      pc.ontrack = null
      pc.onconnectionstatechange = null
      try {
        pc.close()
      } catch {
        // Ignore
      }
    }
    pcsRef.current.clear()
    remoteStreamsRef.current.clear()
    remoteDescSetRef.current.clear()
    pendingIceRef.current.clear()
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
  }, [])

  const flushOutgoingIce = useCallback(() => {
    if (iceFlushTimerRef.current !== null) {
      window.clearTimeout(iceFlushTimerRef.current)
      iceFlushTimerRef.current = null
    }
    const roomId = roomIdRef.current
    if (!roomId || endedRef.current) return
    for (const [peerId, queue] of outgoingIceRef.current.entries()) {
      if (queue.length === 0) continue
      const batch = queue.splice(0, queue.length)
      void sendIceCandidatesBatch({
        callId: roomId,
        recipientId: peerId,
        candidates: batch,
      }).catch(() => undefined)
    }
  }, [])

  const queueIce = useCallback((peerId: string, candidate: RTCIceCandidate) => {
    const list = outgoingIceRef.current.get(peerId) ?? []
    list.push(JSON.stringify(candidate.toJSON()))
    outgoingIceRef.current.set(peerId, list)
    if (iceFlushTimerRef.current === null) {
      iceFlushTimerRef.current = window.setTimeout(() => flushOutgoingIce(), 120)
    }
  }, [flushOutgoingIce])

  const getOrCreatePC = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(peerId)
      if (existing) return existing

      const pc = new RTCPeerConnection(RTC_CONFIG)
      pcsRef.current.set(peerId, pc)

      const localStream = localStreamRef.current
      if (localStream) {
        localStream.getTracks().forEach((t) => pc.addTrack(t, localStream))
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' })
        if (callType === 'video') {
          pc.addTransceiver('video', { direction: 'recvonly' })
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && !endedRef.current) {
          queueIce(peerId, event.candidate)
        } else if (!event.candidate) {
          flushOutgoingIce()
        }
      }

      pc.ontrack = (event) => {
        let stream = remoteStreamsRef.current.get(peerId)
        if (!stream) {
          stream = event.streams?.[0] ?? new MediaStream()
          remoteStreamsRef.current.set(peerId, stream)
        }
        if (!stream.getTracks().includes(event.track)) {
          stream.addTrack(event.track)
        }
        const snapshot = stream
        setRemoteStreams((prev) => ({ ...prev, [peerId]: snapshot }))
        setPeerConnected((prev) => ({ ...prev, [peerId]: true }))
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setPeerConnected((prev) => ({ ...prev, [peerId]: true }))
          setStatus('Terhubung')
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setPeerConnected((prev) => ({ ...prev, [peerId]: false }))
        }
      }

      return pc
    },
    [callType, flushOutgoingIce, queueIce],
  )

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    if (!remoteDescSetRef.current.get(peerId)) return
    const queued = pendingIceRef.current.get(peerId) ?? []
    pendingIceRef.current.set(peerId, [])
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c))
      } catch {
        // Ignore stale
      }
    }
  }, [])

  const acquireLocalStream = useCallback(async (): Promise<MediaStream | null> => {
    setMediaWarning('')
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setMediaWarning('Akses mikrofon/kamera memerlukan koneksi HTTPS.')
      return null
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaWarning('Browser tidak mendukung akses mikrofon/kamera.')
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
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false })
          setCamOn(false)
          setMediaWarning('Kamera tidak dapat diakses. Melanjutkan dengan suara saja.')
          return audioOnly
        } catch {
          // Fall through
        }
      }
      setMediaWarning(describeMediaError(err, callType === 'video'))
      return null
    }
  }, [callType])

  const startRoom = useCallback(async () => {
    if (endedRef.current) return
    setRetrying(true)
    cleanupAll()
    seenIdsRef.current.clear()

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

    let roomId = roomIdRef.current
    let roomParticipants = participants

    try {
      if (mode === 'outgoing' && !roomId) {
        const res = await initiateMultiWebRTCCall({ calleeIds, callType })
        roomId = res.roomId
        roomParticipants = res.participants
        roomIdRef.current = roomId
        setParticipants(roomParticipants)
      } else if (roomId) {
        roomParticipants = await getMultiCallParticipants(roomId)
        setParticipants(roomParticipants)
        await updateMultiCallMemberStatus({ roomId, status: 'active' }).catch(() => undefined)
      }
    } catch {
      setStatus('Gagal membuat panggilan grup')
      setRetrying(false)
      return
    }

    if (!roomId || !mountedRef.current || endedRef.current) {
      setRetrying(false)
      return
    }

    // Deterministic tie-breaker: peer with smaller userId initiates the WebRTC offer
    const others = roomParticipants.filter((p) => p.userId !== currentUserId)
    for (const peer of others) {
      const pc = getOrCreatePC(peer.userId)
      if (currentUserId < peer.userId) {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: callType === 'video',
          })
          await pc.setLocalDescription(offer)
          await sendCallSignal({
            callId: roomId,
            recipientId: peer.userId,
            signalType: 'offer',
            payload: JSON.stringify(offer),
          })
        } catch {
          // Ignore single peer error so others still connect
        }
      }
    }

    setStatus(mode === 'outgoing' ? `Memanggil ${others.length} orang…` : 'Menghubungkan…')
    setRetrying(false)
  }, [acquireLocalStream, callType, calleeIds, cleanupAll, currentUserId, getOrCreatePC, mode, participants])

  useEffect(() => {
    mountedRef.current = true
    endedRef.current = false
    void startRoom()

    const pollTick = async () => {
      const roomId = roomIdRef.current
      if (!roomId || endedRef.current || pollInFlightRef.current) return
      pollInFlightRef.current = true
      try {
        const res = await pollMultiCallSignals({
          roomId,
          seenIds: Array.from(seenIdsRef.current),
        })

        for (const sig of res.signals) {
          seenIdsRef.current.add(sig.id)
          const peerId = sig.senderId

          if (sig.signalType === 'hangup' || sig.signalType === 'reject') {
            const pc = pcsRef.current.get(peerId)
            if (pc) {
              try {
                pc.close()
              } catch {
                // Ignore
              }
              pcsRef.current.delete(peerId)
            }
            remoteStreamsRef.current.delete(peerId)
            setRemoteStreams((prev) => {
              const copy = { ...prev }
              delete copy[peerId]
              return copy
            })
            setPeerConnected((prev) => {
              const copy = { ...prev }
              delete copy[peerId]
              return copy
            })
            continue
          }

          const pc = getOrCreatePC(peerId)

          if (sig.signalType === 'offer') {
            const offer = JSON.parse(sig.payload) as RTCSessionDescriptionInit
            if (pc.signalingState === 'stable' && !remoteDescSetRef.current.get(peerId)) {
              await pc.setRemoteDescription(new RTCSessionDescription(offer))
              remoteDescSetRef.current.set(peerId, true)
              await flushPendingIce(peerId, pc)

              const answer = await pc.createAnswer()
              await pc.setLocalDescription(answer)
              await sendCallSignal({
                callId: roomId,
                recipientId: peerId,
                signalType: 'answer',
                payload: JSON.stringify(answer),
              })
            }
          } else if (sig.signalType === 'answer') {
            const answer = JSON.parse(sig.payload) as RTCSessionDescriptionInit
            if (pc.signalingState !== 'stable') {
              await pc.setRemoteDescription(new RTCSessionDescription(answer))
              remoteDescSetRef.current.set(peerId, true)
              await flushPendingIce(peerId, pc)
            }
          } else if (sig.signalType === 'ice' && sig.payload) {
            const candidate = JSON.parse(sig.payload) as RTCIceCandidateInit
            if (remoteDescSetRef.current.get(peerId)) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate))
              } catch {
                // Ignore stale ICE
              }
            } else {
              const list = pendingIceRef.current.get(peerId) ?? []
              list.push(candidate)
              pendingIceRef.current.set(peerId, list)
            }
          }
        }

        if (res.activeCount === 0 && !endedRef.current) {
          endedRef.current = true
          setStatus('Panggilan berakhir')
          cleanupAll()
          window.setTimeout(() => {
            if (mountedRef.current) onCloseRef.current()
          }, 500)
        }
      } catch {
        // Ignore transient poll error
      } finally {
        pollInFlightRef.current = false
      }
    }

    const poller = window.setInterval(() => void pollTick(), 300)
    return () => {
      mountedRef.current = false
      window.clearInterval(poller)
      cleanupAll()
    }
      // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (connectedCount === 0) return
    setStatus('Terhubung')
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [connectedCount])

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
    const roomId = roomIdRef.current
    setStatus('Mengakhiri…')
    cleanupAll()

    if (roomId) {
      await Promise.allSettled([
        sendCallSignal({
          callId: roomId,
          recipientId: '*',
          signalType: 'hangup',
        }),
        updateMultiCallMemberStatus({
          roomId,
          status: connectedCount > 0 ? 'ended' : 'missed',
          durationSeconds: seconds,
        }),
      ])
    }
    onClose()
  }

  const remoteParticipants = participants.filter((p) => p.userId !== currentUserId)
  const totalTiles = remoteParticipants.length + 1
  const gridCols = totalTiles <= 2 ? 1 : 2

  return (
    <div
      className="hc-modal-backdrop hc-wa-call-backdrop is-video"
      role="dialog"
      aria-modal="true"
      aria-label="Panggilan multi-orang"
    >
      <div className="hc-call-card hc-wa-call-card hc-multi-call-card">
        <div className="hc-multi-top">
          <span className="hc-call-type">
            <Users size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />
            {callType === 'video' ? 'VIDEO GRUP' : 'SUARA GRUP'} · {totalTiles} PESERTA
          </span>
          <p className="hc-call-status">
            {status}{connectedCount > 0 ? ` · ${formatDuration(seconds)}` : ''}
          </p>
        </div>

        <div
          className="hc-multi-grid"
          style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
        >
          {remoteParticipants.map((peer) => (
            <RemoteMediaTile
              key={peer.userId}
              name={peer.name}
              image={peer.image}
              stream={remoteStreams[peer.userId] ?? null}
              callType={callType}
              connected={Boolean(peerConnected[peer.userId])}
            />
          ))}

          <div className="hc-multi-tile is-self">
            {callType === 'video' && camOn ? (
              <video ref={localVideoRef} autoPlay muted playsInline className="hc-multi-video is-mirror" />
            ) : (
              <div className="hc-multi-avatar-wrap">
                <div className="hc-wa-avatar">Kamu</div>
              </div>
            )}
            <span className="hc-multi-label">Kamu</span>
          </div>
        </div>

        <div className="hc-wa-call-bottom hc-multi-bottom">
          {mediaWarning && (
            <div className="hc-wa-warn-box">
              <p className="hc-inline-warn">{mediaWarning}</p>
              <button
                type="button"
                className="hc-btn-small"
                onClick={() => void startRoom()}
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
            <button
              type="button"
              className="hc-circle-btn hc-wa-btn is-hangup"
              onClick={() => void handleHangUp()}
              aria-label="Akhiri panggilan"
            >
              <PhoneOff size={22} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
