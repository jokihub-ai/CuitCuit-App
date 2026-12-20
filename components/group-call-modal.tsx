'use client'

import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, Users, Video, VideoOff } from 'lucide-react'
import { endCallLog, startCallLog } from '@/app/actions/features'
import { getGroupMembers } from '@/app/actions/groups'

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
  const [status, setStatus] = useState('Menghubungkan ke grup…')
  const [mediaWarning, setMediaWarning] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const callIdRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true

    async function setup() {
      try {
        const list = await getGroupMembers(groupId)
        if (active) setMembers(list)
      } catch {
        // Non-blocking
      }

      try {
        const id = await startCallLog({ calleeId: `group:${groupId}`, conversationId: groupId, callType })
        callIdRef.current = id
      } catch {
        // Ignore logging failure so UI stays responsive
      }

      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: callType === 'video',
          })
          if (!active) {
            stream.getTracks().forEach((t) => t.stop())
            return
          }
          streamRef.current = stream
          if (videoRef.current && callType === 'video') {
            videoRef.current.srcObject = stream
          }
          setStatus('Terhubung')
        } else {
          setMediaWarning('Perangkat tidak mendukung akses mikrofon/kamera.')
          setStatus('Simulasi Panggilan Grup')
        }
      } catch {
        setMediaWarning('Izin mikrofon/kamera ditolak atau tidak tersedia.')
        setStatus('Simulasi Panggilan Grup')
      }
    }

    void setup()

    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1)
    }, 1000)

    return () => {
      active = false
      window.clearInterval(timer)
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [groupId, callType])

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

        {mediaWarning && <p className="hc-inline-warn">{mediaWarning}</p>}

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
