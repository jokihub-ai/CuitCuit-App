'use client'

import { useEffect, useRef, useState } from 'react'
import { Phone, PhoneOff, Video } from 'lucide-react'
import { CallModal } from '@/components/call-modal'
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

  useEffect(() => {
    if (accepted) return

    let active = true
    const poll = async () => {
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
      }
    }

    void poll()
    const timer = window.setInterval(() => void poll(), 2500)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [accepted])

  async function handleReject() {
    if (!incoming) return
    const target = incoming
    dismissedIdsRef.current.add(target.callId)
    setIncoming(null)
    await sendCallSignal({
      callId: target.callId,
      recipientId: target.callerId,
      signalType: 'reject',
    }).catch(() => undefined)
    await updateWebRTCCallStatus({
      callId: target.callId,
      status: 'rejected',
    }).catch(() => undefined)
  }

  function handleAccept() {
    if (!incoming) return
    const target = incoming
    dismissedIdsRef.current.add(target.callId)
    setIncoming(null)
    setAccepted(target)
  }

  if (accepted) {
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
    <div className="hc-incoming-backdrop" role="alertdialog" aria-modal="true" aria-label={`Panggilan masuk dari ${incoming.callerName}`}>
      <div className="hc-incoming-card">
        <span className="hc-call-type">
          {incoming.callType === 'video' ? 'PANGGILAN VIDEO MASUK' : 'PANGGILAN SUARA MASUK'}
        </span>
        <div className="hc-incoming-avatar">
          {incoming.callerImage ? (
            <img src={incoming.callerImage} alt={incoming.callerName} />
          ) : (
            initials(incoming.callerName)
          )}
        </div>
        <h2>{incoming.callerName}</h2>
        <p className="hc-call-status">Berdering…</p>
        <div className="hc-incoming-actions">
          <button
            type="button"
            className="hc-circle-btn is-hangup"
            onClick={() => void handleReject()}
            aria-label="Tolak panggilan"
          >
            <PhoneOff size={21} />
          </button>
          <button
            type="button"
            className="hc-circle-btn is-answer"
            onClick={handleAccept}
            aria-label="Terima panggilan"
          >
            {incoming.callType === 'video' ? <Video size={21} /> : <Phone size={21} />}
          </button>
        </div>
      </div>
    </div>
  )
}
