'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, RefreshCw, Users, Video, VideoOff } from 'lucide-react'
import { endCallLog, startCallLog } from '@/app/actions/features'
import { getGroupMembers } from '@/app/actions/groups'
import { describeMediaError } from '@/lib/media-permissions'
import { startRingbackTone, stopRingbackTone, unlockAudioAlerts } from '@/lib/sound-alerts'

type GroupMemberItem = {
  id: string
  name: string
  image: string | null
  role: string
}

type GroupCallModalProps = {
  groupId: string
  groupName: string
  currentUserId: string
  callType: 'voice' | 'video'
  onClose: () => void
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0')
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'H'
}

export function GroupCallModal({
  groupId,
  groupName,
  currentUserId,
  callType,
  onClose,
}: GroupCallModalProps) {
  const [members, setMembers] = useState<GroupMemberItem[]>([])
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(callType === 'video')
  const [seconds, setSeconds] = useState(0)
  const [status, setStatus] = useState('Menghubungkan…')
  const [mediaWarning, setMediaWarning] = useState('')
  const [retrying, setRetrying] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const callIdRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  const requestMedia = useCallback(async () => {
    setRetrying(true)
    setMediaWarning('')
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setMediaWarning('Akses mikrofon/kamera memerlukan koneksi HTTPS yang aman.')
      setStatus('Simulasi Panggilan Grup')
      setRetrying(false)
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaWarning('Perangkat tidak mendukung akses mikrofon/kamera.')
      setStatus('Simulasi Panggilan Grup')
      setRetrying(false)
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video',
      })
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      if (videoRef.current && callType === 'video') {
        videoRef.current.srcObject = stream
      }
      setMicOn(true)
      setCamOn(callType === 'video')
      setStatus('Terhubung')
    } catch (err) {
      if (callType === 'video') {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
          if (!mountedRef.current) {
            audioOnly.getTracks().forEach((t) => t.stop())
            return
          }
          streamRef.current = audioOnly
          setMicOn(true)
          setCamOn(false)
          setMediaWarning('Kamera tidak dapat diakses. Panggilan grup dilanjutkan dengan suara saja.')
          setStatus('Terhubung (Suara)')
          setRetrying(false)
          return
        } catch {
          // Fall through to detailed error message below
        }
      }
      setMediaWarning(describeMediaError(err, callType === 'video'))
      setStatus('Izin Diperlukan')
    } finally {
      if (mountedRef.current) setRetrying(false)
    }
  }, [callType])

  useEffect(() => {
    unlockAudioAlerts()
    const isCalling = status === 'Menghubungkan…'
    if (isCalling) {
      startRingbackTone()
    } else {
      stopRingbackTone()
    }
    return () => {
      stopRingbackTone()
    }
  }, [status])

  useEffect(() => {
    mountedRef.current = true

    async function setup() {
      try {
        const list = await getGroupMembers(groupId)
        if (mountedRef.current) setMembers(list)
      } catch {
        // Ignore member list error
      }

      try {
        const id = await startCallLog({ calleeId: `group:${groupId}`, conversationId: groupId, callType })
        callIdRef.current = id
      } catch {
        // Ignore logging failure so UI stays responsive
      }

      await requestMedia()
    }

    void setup()

    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1)
    }, 1000)

    return () => {
      mountedRef.current = false
      window.clearInterval(timer)
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [groupId, callType, requestMedia])

  function toggleMic() {
    const next = !micOn
    setMicOn(next)
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next
    })
  }

  function toggleCam() {
    const next = !camOn
    setCamOn(next)
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next
    })
  }

  async function handleHangUp() {
    stopRingbackTone()
    streamRef.current?.getTracks().forEach((t) => t.stop())
    if (callIdRef.current) {
      try {
        await endCallLog(callIdRef.current, seconds)
      } catch {
        // Ignore logging error
      }
    }
    onClose()
  }

  return (
    <div className="hc-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Panggilan grup ${groupName}`}>
      <div className="hc-call-card" style={{ maxWidth: 460 }}>
        <span className="hc-call-type">{callType === 'video' ? 'PANGGILAN VIDEO GRUP' : 'PANGGILAN SUARA GRUP'}</span>
        <h2>{groupName}</h2>
        <p className="hc-call-status">
          <Users size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
          {members.length || 1} peserta · {status} · {formatDuration(seconds)}
        </p>

        {callType === 'video' && (
          <div className="hc-video-preview">
            <video ref={videoRef} autoPlay muted playsInline />
          </div>
        )}

        {members.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', margin: '10px 0' }}>
            {members.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.1)',
                  fontSize: 12,
                }}
              >
                <span className="avatar avatar-small" style={{ width: 22, height: 22, fontSize: 10 }}>
                  {initials(m.name)}
                </span>
                <span>{m.id === currentUserId ? `${m.name} (Kamu)` : m.name}</span>
              </div>
            ))}
          </div>
        )}

        {mediaWarning && (
          <>
            <p className="hc-inline-warn">{mediaWarning}</p>
            <button
              type="button"
              className="hc-btn-small"
              onClick={() => void requestMedia()}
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
            aria-label="Akhiri panggilan grup"
          >
            <PhoneOff size={19} />
          </button>
        </div>
      </div>
    </div>
  )
}
