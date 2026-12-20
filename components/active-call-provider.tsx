'use client'

import { createContext, type ReactNode, useCallback, useContext, useState } from 'react'
import { CallModal } from '@/components/call-modal'
import { MultiCallModal } from '@/components/multi-call-modal'
import type { MultiCallParticipant } from '@/app/actions/webrtc'

export type SingleCallRequest = {
  kind: 'single'
  peerId: string
  peerName: string
  conversationId?: string
  callType: 'voice' | 'video'
  mode?: 'outgoing' | 'incoming'
  existingCallId?: string
}

export type MultiCallRequest = {
  kind: 'multi'
  currentUserId: string
  callType: 'voice' | 'video'
  mode: 'outgoing' | 'incoming'
  calleeIds?: string[]
  existingRoomId?: string
  initialParticipants?: MultiCallParticipant[]
}

export type ActiveCallRequest = SingleCallRequest | MultiCallRequest

type ActiveCallContextValue = {
  activeCall: ActiveCallRequest | null
  startSingleCall: (params: Omit<SingleCallRequest, 'kind'>) => void
  startMultiCall: (params: Omit<MultiCallRequest, 'kind'>) => void
  endCall: () => void
}

const ActiveCallContext = createContext<ActiveCallContextValue>({
  activeCall: null,
  startSingleCall: () => undefined,
  startMultiCall: () => undefined,
  endCall: () => undefined,
})

export function useActiveCall() {
  return useContext(ActiveCallContext)
}

export function ActiveCallProvider({ children }: { children: ReactNode }) {
  const [activeCall, setActiveCall] = useState<ActiveCallRequest | null>(null)

  const startSingleCall = useCallback((params: Omit<SingleCallRequest, 'kind'>) => {
    setActiveCall({ kind: 'single', ...params })
  }, [])

  const startMultiCall = useCallback((params: Omit<MultiCallRequest, 'kind'>) => {
    setActiveCall({ kind: 'multi', ...params })
  }, [])

  const endCall = useCallback(() => {
    setActiveCall(null)
  }, [])

  return (
    <ActiveCallContext.Provider value={{ activeCall, startSingleCall, startMultiCall, endCall }}>
      {children}
      {activeCall?.kind === 'single' && (
        <CallModal
          key={activeCall.existingCallId ?? `${activeCall.peerId}-${activeCall.callType}`}
          peerId={activeCall.peerId}
          peerName={activeCall.peerName}
          conversationId={activeCall.conversationId}
          callType={activeCall.callType}
          mode={activeCall.mode}
          existingCallId={activeCall.existingCallId}
          onClose={endCall}
        />
      )}
      {activeCall?.kind === 'multi' && (
        <MultiCallModal
          key={activeCall.existingRoomId ?? `multi-${activeCall.callType}-${(activeCall.calleeIds ?? []).join(',')}`}
          currentUserId={activeCall.currentUserId}
          callType={activeCall.callType}
          mode={activeCall.mode}
          calleeIds={activeCall.calleeIds}
          existingRoomId={activeCall.existingRoomId}
          initialParticipants={activeCall.initialParticipants}
          onClose={endCall}
        />
      )}
    </ActiveCallContext.Provider>
  )
}
