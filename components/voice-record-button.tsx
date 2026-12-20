'use client'

import { useEffect, useRef, useState } from 'react'
import { Mic, Square, X } from 'lucide-react'
import { describeMediaError } from '@/lib/media-permissions'

function formatSec(sec: number) {
  const m = Math.floor(sec / 60)
  const s = (sec % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

export function VoiceRecordButton({
  disabled,
  onRecorded,
  onError,
}: {
  disabled?: boolean
  onRecorded: (file: File) => void | Promise<void>
  onError?: (msg: string) => void
}) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const timerRef = useRef<number | null>(null)
  const cancelledRef = useRef(false)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  function stopTracks() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    recorderRef.current = null
    setRecording(false)
    setSeconds(0)
  }

  async function startRecording() {
    if (disabled || recording) return
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError?.('Browser Anda belum mendukung perekaman pesan suara.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
      const mimeType = preferred.find((t) => MediaRecorder.isTypeSupported(t))
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)

      cancelledRef.current = false
      chunksRef.current = []
      streamRef.current = stream
      recorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
      }

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current
        const finalType = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0].trim()
        const ext = finalType.includes('ogg') ? 'ogg' : finalType.includes('mp4') ? 'm4a' : 'webm'
        const blob = new Blob(chunksRef.current, { type: finalType })
        chunksRef.current = []
        stopTracks()
        if (!wasCancelled && blob.size > 0) {
          const file = new File([blob], `pesan-suara-${Date.now()}.${ext}`, { type: finalType })
          void onRecorded(file)
        }
      }

      recorder.start()
      setRecording(true)
      setSeconds(0)
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1)
      }, 1000)
    } catch (err) {
      stopTracks()
      onError?.(describeMediaError(err, false))
    }
  }

  function finishAndSend() {
    if (!recording || !recorderRef.current) return
    cancelledRef.current = false
    if (recorderRef.current.state !== 'inactive') recorderRef.current.stop()
  }

  function cancelRecording() {
    if (!recording || !recorderRef.current) return
    cancelledRef.current = true
    if (recorderRef.current.state !== 'inactive') recorderRef.current.stop()
  }

  if (recording) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: '#dc2626', minWidth: 36, textAlign: 'right' }}>
          ● {formatSec(seconds)}
        </span>
        <button
          type="button"
          className="composer-tool"
          onClick={cancelRecording}
          aria-label="Batalkan rekaman suara"
          title="Batal"
        >
          <X size={16} />
        </button>
        <button
          type="button"
          className="send-button"
          style={{ background: '#dc2626' }}
          onClick={finishAndSend}
          aria-label="Kirim pesan suara"
          title="Stop & kirim pesan suara"
        >
          <Square size={15} fill="currentColor" />
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      className="composer-tool"
      disabled={disabled}
      onClick={() => void startRecording()}
      aria-label="Rekam pesan suara"
      title="Rekam pesan suara"
    >
      <Mic size={19} />
    </button>
  )
}
