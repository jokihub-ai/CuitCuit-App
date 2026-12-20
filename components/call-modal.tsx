'use client'

import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react'
import { endCallLog, startCallLog } from '@/app/actions/features'

type CallModalProps = {
  peerId: string
  peerName: string
  conversationId?: string
  callType: 'voice' | 'video'
  onClose: () => void
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0')
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

export function CallModal({ peerId, peerName, conversationId, callType, onClose }: CallModalProps) {
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(callType === 'video')
  const [seconds, setSeconds] = useState(0)
  const [status, setStatus] = useState('Menghubungkan…')
  const [mediaWarning, setMediaWarning] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const callIdRef = useRef<string | null>(null)

  useEffect(() => {
    let active = true

    async function setup() {
      try {
        const id = await startCallLog({ calleeId: peerId, conversationId, callType })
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
          setStatus('Simulasi Panggilan')
        }
      } catch {
        setMediaWarning('Izin mikrofon/kamera ditolak atau tidak tersedia.')
        setStatus('Simulasi Panggilan')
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
  }, [peerId, conversationId, callType])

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
    <div className="hc-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Panggilan dengan ${peerName}`}>
      <div className="hc-call-card">
        <span className="hc-call-type">{callType === 'video' ? 'PANGGILAN VIDEO' : 'PANGGILAN SUARA'}</span>
        <h2>{peerName}</h2>
        <p className="hc-call-status">{status} · {formatDuration(seconds)}</p>
        {callType === 'video' && (
          <div className="hc-video-preview">
            <video ref={videoRef} autoPlay muted playsInline />
          </div>
        )}
        {mediaWarning && <p className="hc-inline-warn">{mediaWarning}</p>}
        <div className="hc-call-controls">
          <button type="button" className={`hc-circle-btn ${!micOn ? 'is-off' : ''}`} onClick={toggleMic} aria-label={micOn ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}>
            {micOn ? <Mic size={19} /> : <MicOff size={19} />}
          </button>
          {callType === 'video' && (
            <button type="button" className={`hc-circle-btn ${!camOn ? 'is-off' : ''}`} onClick={toggleCam} aria-label={camOn ? 'Matikan kamera' : 'Nyalakan kamera'}>
              {camOn ? <Video size={19} /> : <VideoOff size={19} />}
            </button>
          )}
          <button type="button" className="hc-circle-btn is-hangup" onClick={() => void handleHangUp()} aria-label="Akhiri panggilan">
            <PhoneOff size={19} />
          </button>
        </div>
      </div>
    </div>
  )
}
