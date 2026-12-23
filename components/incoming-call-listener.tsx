'use client'

import { useEffect, useRef, useState } from 'react'
import { useActiveCall } from '@/components/active-call-provider'
import { SwipeCallSlider } from '@/components/swipe-call-slider'
import { showSystemNotification, startRingtone, stopRingtone, unlockAudioAlerts } from '@/lib/sound-alerts'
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
  const { activeCall, startSingleCall, startMultiCall } = useActiveCall()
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
        const callTitle = incoming.isMultiCall
          ? incoming.callType === 'video'
            ? 'Panggilan Video Grup Masuk'
            : 'Panggilan Suara Grup Masuk'
          : incoming.callType === 'video'
            ? 'Panggilan Video Masuk'
            : 'Panggilan Suara Masuk'
        void showSystemNotification({
          title: callTitle,
          body: `${incoming.callerName} sedang memanggil Anda…`,
          tag: incoming.callId,
          url: '/calls',
        })
      }
    } else {
      stopRingtone()
    }
    return () => {
      stopRingtone()
    }
  }, [incoming])

  useEffect(() => {
    if (activeCall) return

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
    const timer = window.setInterval(() => void poll(), 800)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [activeCall])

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
    if (target.isMultiCall && target.roomId) {
      startMultiCall({
        currentUserId: target.calleeId,
        callType: target.callType,
        mode: 'incoming',
        existingRoomId: target.roomId,
      })
    } else {
      startSingleCall({
        peerId: target.callerId,
        peerName: target.callerName,
        conversationId: target.conversationId ?? undefined,
        callType: target.callType,
        mode: 'incoming',
        existingCallId: target.callId,
      })
    }
  }

  if (!incoming) return null

  return (
    <div className="hc-incoming-backdrop hc-wa-incoming" role="alertdialog" aria-modal="true" aria-label={`Panggilan masuk dari ${incoming.callerName}`}>
      <div className="hc-incoming-card hc-wa-incoming-card">
        <div className="hc-voice-bubbles" aria-hidden="true">
          <span className="hc-voice-bubble b1"><img src="/celoteh-logo.png" alt="" /></span>
          <span className="hc-voice-bubble b2"><img src="/celoteh-logo.png" alt="" /></span>
          <span className="hc-voice-bubble b3"><img src="/celoteh-logo.png" alt="" /></span>
          <span className="hc-voice-bubble b4"><img src="/celoteh-logo.png" alt="" /></span>
          <span className="hc-voice-bubble b5"><img src="/celoteh-logo.png" alt="" /></span>
        </div>
        <div className="hc-wa-call-top">
          <span className="hc-call-type">
            {incoming.isMultiCall ? (incoming.callType === 'video' ? 'PANGGILAN VIDEO GRUP MASUK' : 'PANGGILAN SUARA GRUP MASUK') : (incoming.callType === 'video' ? 'PANGGILAN VIDEO MASUK' : 'PANGGILAN SUARA MASUK')}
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
          <SwipeCallSlider
            callType={incoming.callType}
            onAccept={handleAccept}
            onReject={() => void handleReject()}
          />
        </div>
      </div>
    </div>
  )
}
