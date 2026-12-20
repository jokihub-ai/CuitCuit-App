'use client'

import { useEffect, useRef, useState } from 'react'
import { Phone, PhoneOff, Video } from 'lucide-react'
import { CallModal } from '@/components/call-modal'
import { showSystemNotification, startRingtone, stopRingtone, unlockAudioAlerts } from '@/lib/sound-alerts'
import { MultiCallModal } from '@/components/multi-call-modal'
import {
  getIncomingCall,
  sendCallSignal,
  updateWebRTCCallStatus,
  type IncomingCallInfo,
} from '@/app/actions/webrtc'

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'C'
}

export function IncomingCallListener() {
  const [incoming, setIncoming] = useState<IncomingCallInfo | null>(null)
  const [accepted, setAccepted] = useState<IncomingCallInfo | null>(null)
  const dismissedIdsRef = useRef<Set<string>>(new Set())
  const inFlightRef = useRef(false)

  useEffect(() => {
    unlockAudioAlerts()
  }, [])

  // Play looping phone ringtone + vibration while an incoming call is ringing
  useEffect(() => {
    if (incoming) {
      startRingtone()
      if (document.hidden) {
        showSystemNotification(
          incoming.callType === 'video' ? 'Panggilan Video Masuk' : 'Panggilan Suara Masuk',
          `${incoming.callerName} sedang memanggil Anda…`,
        )
      }
    } else {
      stopRingtone()
    }
    return () => {
      stopRingtone()
    }
  }, [incoming])

  useEffect(() => {
    if (accepted) return

    let active = true
    const poll = async () => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      try {
        const call = await getIncomingCall()
        if (!active) return
        if (!call) {
          setIncoming(null)
          return
        }
        if (dismissedIdsRef.current.has(call.callId)) return
        setIncoming(call)
      } catch {
        // Ignore when signed out or transient network error
      } finally {
        inFlightRef.current = false
      }
    }

    void poll()
    const timer = window.setInterval(() => void poll(), 1200)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [accepted])

  async function handleReject() {
    if (!incoming) return
    stopRingtone()
    const target = incoming
    dismissedIdsRef.current.add(target.callId)
    setIncoming(null)
    await Promise.allSettled([
      sendCallSignal({
        callId: target.callId,
        recipientId: target.callerId,
        signalType: 'reject',
      }),
      updateWebRTCCallStatus({
        callId: target.callId,
        status: 'rejected',
      }),
    ])
  }

  function handleAccept() {
    if (!incoming) return
    stopRingtone()
    const target = incoming
    dismissedIdsRef.current.add(target.callId)
    setIncoming(null)
    setAccepted(target)
  }

  if (accepted) {
    if (accepted.isMultiCall && accepted.roomId) {
      return (
        <MultiCallModal
          currentUserId={accepted.calleeId}
          callType={accepted.callType}
          mode="incoming"
          existingRoomId={accepted.roomId}
          onClose={() => setAccepted(null)}
        />
      )
    }
    return (
      <CallModal
        peerId={accepted.callerId}
        peerName={accepted.callerName}
        conversationId={accepted.conversationId ?? undefined}
        callType={accepted.callType}
        mode="incoming"
        existingCallId={accepted.callId}
        onClose={() => setAccepted(null)}
      />
    )
  }

  if (!incoming) return null

  return (
    <div className="hc-incoming-backdrop hc-wa-incoming" role="alertdialog" aria-modal="true" aria-label={`Panggilan masuk dari ${incoming.callerName}`}>
      <div className="hc-incoming-card hc-wa-incoming-card">
        <div className="hc-wa-call-top">
          <span className="hc-call-type">
            {incoming.callType === 'video' ? 'PANGGILAN VIDEO MASUK' : 'PANGGILAN SUARA MASUK'}
          </span>
          <h2>{incoming.callerName}</h2>
          <p className="hc-call-status">Berdering…</p>
        </div>
        <div className="hc-wa-voice-center">
          <div className="hc-incoming-avatar hc-wa-avatar hc-wa-avatar-lg is-ringing">
            {incoming.callerImage ? (
              <img src={incoming.callerImage} alt={incoming.callerName} />
            ) : (
              initials(incoming.callerName)
            )}
          </div>
        </div>
        <div className="hc-wa-call-bottom">
          <div className="hc-incoming-actions hc-wa-incoming-actions">
            <div className="hc-wa-action-col">
              <button
                type="button"
                className="hc-circle-btn hc-wa-btn-lg is-hangup"
                onClick={() => void handleReject()}
                aria-label="Tolak panggilan"
              >
                <PhoneOff size={24} />
              </button>
              <span>Tolak</span>
            </div>
            <div className="hc-wa-action-col">
              <button
                type="button"
                className="hc-circle-btn hc-wa-btn-lg is-answer"
                onClick={handleAccept}
                aria-label="Terima panggilan"
              >
                {incoming.callType === 'video' ? <Video size={24} /> : <Phone size={24} />}
              </button>
              <span>Terima</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
