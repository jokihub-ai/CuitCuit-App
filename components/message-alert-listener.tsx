'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Gift, MessageCircle, Send, VolumeX, Wallet, X } from 'lucide-react'
import {
  getLatestIncomingCommentAlert,
  getLatestIncomingGiftAlert,
  getLatestIncomingGroupAlert,
  getLatestIncomingMessageAlert,
  getLatestWalletAlerts,
  type IncomingCommentAlert,
  type IncomingGiftAlert,
  type IncomingGroupAlert,
  type IncomingMessageAlert,
  type IncomingWalletAlert,
} from '@/app/actions/notifications'
import {
  playChirpReceiveSound,
  playCommentNotificationSound,
  playGiftNotificationSound,
  playGroupNotificationSound,
  playWalletNotificationSound,
  registerNotificationServiceWorker,
  showSystemNotification,
  unlockAudioAlerts,
} from '@/lib/sound-alerts'

export function MessageAlertListener() {
  const router = useRouter()
  const [toast, setToast] = useState<IncomingMessageAlert | null>(null)
  const [groupToast, setGroupToast] = useState<IncomingGroupAlert | null>(null)
  const lastSeenGroupIdRef = useRef<string | null>(null)
  const groupInitRef = useRef(false)
  const groupTimerRef = useRef<number | null>(null)
  const [commentToast, setCommentToast] = useState<IncomingCommentAlert | null>(null)
  const lastSeenCommentIdRef = useRef<string | null>(null)
  const commentInitRef = useRef(false)
  const commentTimerRef = useRef<number | null>(null)
  const [giftToast, setGiftToast] = useState<IncomingGiftAlert | null>(null)
  const lastSeenGiftIdRef = useRef<string | null>(null)
  const giftInitRef = useRef(false)
  const giftTimerRef = useRef<number | null>(null)
  const [walletToast, setWalletToast] = useState<IncomingWalletAlert | null>(null)
  const walletStatusMapRef = useRef<Map<string, string>>(new Map())
  const walletInitRef = useRef(false)
  const walletTimerRef = useRef<number | null>(null)
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [busy, setBusy] = useState(false)
  const lastSeenIdRef = useRef<string | null>(null)
  const initializedRef = useRef(false)
  const inFlightRef = useRef(false)
  const hideTimerRef = useRef<number | null>(null)

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }

  const scheduleHide = (delay = 6000) => {
    clearHideTimer()
    hideTimerRef.current = window.setTimeout(() => {
      setToast(null)
      setReplyOpen(false)
      setReplyText('')
    }, delay)
  }

  useEffect(() => {
    unlockAudioAlerts()
    void registerNotificationServiceWorker()

    let active = true
    const poll = async () => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      try {
        const [latest, latestGroup, latestComment, latestGift, walletAlerts] = await Promise.all([
          getLatestIncomingMessageAlert(),
          getLatestIncomingGroupAlert(),
          getLatestIncomingCommentAlert(),
          getLatestIncomingGiftAlert(),
          getLatestWalletAlerts(),
        ])
        if (!active) return

        if (walletAlerts.length > 0) {
          if (!walletInitRef.current) {
            walletInitRef.current = true
            const initialMap = new Map<string, string>()
            for (const item of walletAlerts) {
              initialMap.set(item.id, item.status)
            }
            walletStatusMapRef.current = initialMap
          } else {
            let changed: IncomingWalletAlert | null = null
            for (const item of walletAlerts) {
              const prevStatus = walletStatusMapRef.current.get(item.id)
              if (prevStatus !== item.status) {
                walletStatusMapRef.current.set(item.id, item.status)
                if (!changed) changed = item
              }
            }
            if (changed) {
              playWalletNotificationSound()
              if (document.hidden) {
                void showSystemNotification({
                  title: changed.title,
                  body: changed.body,
                  tag: changed.key,
                  url: '/wallet',
                })
              }
              setWalletToast(changed)
              if (walletTimerRef.current !== null) window.clearTimeout(walletTimerRef.current)
              walletTimerRef.current = window.setTimeout(() => setWalletToast(null), 8000)
            }
          }
        }

        if (latestGift) {
          if (!giftInitRef.current) {
            giftInitRef.current = true
            lastSeenGiftIdRef.current = latestGift.id
          } else if (latestGift.id !== lastSeenGiftIdRef.current) {
            lastSeenGiftIdRef.current = latestGift.id
            const giftTitle = `Gift dari ${latestGift.senderName}`
            const giftAmount = latestGift.amount > 0 ? ` (+${latestGift.amount.toLocaleString('id-ID')} koin)` : ''
            const giftBody = `${latestGift.giftLabel}${giftAmount}`
            playGiftNotificationSound()
            if (document.hidden) {
              void showSystemNotification({
                title: giftTitle,
                body: giftBody,
                tag: latestGift.id,
                url: '/wallet',
              })
            }
            setGiftToast(latestGift)
            if (walletTimerRef.current !== null) window.clearTimeout(walletTimerRef.current)
      if (giftTimerRef.current !== null) window.clearTimeout(giftTimerRef.current)
            giftTimerRef.current = window.setTimeout(() => setGiftToast(null), 8000)
          }
        }

        if (latestGroup) {
          if (!groupInitRef.current) {
            groupInitRef.current = true
            lastSeenGroupIdRef.current = latestGroup.id
          } else if (latestGroup.id !== lastSeenGroupIdRef.current) {
            lastSeenGroupIdRef.current = latestGroup.id
            const grpTitle = latestGroup.isMention
              ? `Ditandai di ${latestGroup.groupName} · ${latestGroup.senderName}`
              : latestGroup.isReply
                ? `Balasan grup ${latestGroup.groupName} · ${latestGroup.senderName}`
                : `Grup ${latestGroup.groupName} · ${latestGroup.senderName}`
            playGroupNotificationSound()
            if (document.hidden) {
              void showSystemNotification({
                title: grpTitle,
                body: latestGroup.body,
                conversationId: latestGroup.groupId,
                url: '/groups',
              })
            }
            setGroupToast(latestGroup)
            if (groupTimerRef.current !== null) window.clearTimeout(groupTimerRef.current)
            groupTimerRef.current = window.setTimeout(() => setGroupToast(null), 7000)
          }
        }

        if (latestComment) {
          if (!commentInitRef.current) {
            commentInitRef.current = true
            lastSeenCommentIdRef.current = latestComment.id
          } else if (latestComment.id !== lastSeenCommentIdRef.current) {
            lastSeenCommentIdRef.current = latestComment.id
            const targetUrl = latestComment.pageSlug
              ? `/community/${encodeURIComponent(latestComment.pageSlug)}`
              : '/community'
            const cmtTitle = latestComment.isMention
              ? `Ditandai di komentar · ${latestComment.commenterName}`
              : latestComment.pageName
                ? `Komen ${latestComment.pageName} · ${latestComment.commenterName}`
                : `Komen status · ${latestComment.commenterName}`
            playCommentNotificationSound()
            if (document.hidden) {
              void showSystemNotification({
                title: cmtTitle,
                body: latestComment.body,
                conversationId: latestComment.postId,
                url: targetUrl,
              })
            }
            setCommentToast(latestComment)
            if (commentTimerRef.current !== null) window.clearTimeout(commentTimerRef.current)
            commentTimerRef.current = window.setTimeout(() => setCommentToast(null), 7000)
          }
        }

        if (!latest) return

        if (!initializedRef.current) {
          initializedRef.current = true
          lastSeenIdRef.current = latest.id
          return
        }

        if (latest.id !== lastSeenIdRef.current) {
          lastSeenIdRef.current = latest.id

          playChirpReceiveSound()
          if (document.hidden) {
            void showSystemNotification({
              title: latest.senderName,
              body: latest.body,
              conversationId: latest.conversationId,
              url: `/?chat=${encodeURIComponent(latest.conversationId)}`,
            })
          }

          setToast(latest)
          setReplyOpen(false)
          setReplyText('')
          scheduleHide(7000)
        }
      } catch {
        // Ignore when signed out or transient error
      } finally {
        inFlightRef.current = false
      }
    }

    void poll()
    const timer = window.setInterval(() => void poll(), 3000)
    return () => {
      active = false
      window.clearInterval(timer)
      clearHideTimer()
      if (giftTimerRef.current !== null) window.clearTimeout(giftTimerRef.current)
      if (groupTimerRef.current !== null) window.clearTimeout(groupTimerRef.current)
      if (commentTimerRef.current !== null) window.clearTimeout(commentTimerRef.current)
    }
  }, [])

  async function runAction(action: 'mark-read' | 'mute' | 'reply', body?: string) {
    if (!toast || busy) return
    setBusy(true)
    try {
      await fetch('/api/notifications/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, conversationId: toast.conversationId, body }),
      })
      clearHideTimer()
      setToast(null)
      setReplyOpen(false)
      setReplyText('')
    } catch {
      // Ignore transient error
    } finally {
      setBusy(false)
    }
  }

  function handleReplySubmit(e: FormEvent) {
    e.preventDefault()
    if (!replyText.trim()) return
    void runAction('reply', replyText.trim())
  }

  if (!toast && !groupToast && !commentToast && !giftToast && !walletToast) return null

  if (walletToast) {
    return (
      <div
        className="hc-msg-toast hc-msg-toast-rich hc-msg-toast-wallet"
        role="status"
        aria-live="polite"
        onClick={() => {
          if (walletTimerRef.current !== null) window.clearTimeout(walletTimerRef.current)
          setWalletToast(null)
          router.push('/wallet')
        }}
      >
        <div className="hc-msg-toast-top">
          <span className="hc-msg-toast-icon hc-msg-toast-icon-wallet">
            <Wallet size={18} />
          </span>
          <div className="hc-msg-toast-copy">
            <strong>{walletToast.title}</strong>
            <span>{walletToast.body}</span>
          </div>
          <button
            type="button"
            className="hc-msg-toast-close"
            aria-label="Tutup notifikasi transaksi"
            onClick={(e) => {
              e.stopPropagation()
              if (walletTimerRef.current !== null) window.clearTimeout(walletTimerRef.current)
              setWalletToast(null)
            }}
          >
            <X size={15} />
          </button>
        </div>
        <div className="hc-msg-toast-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              if (walletTimerRef.current !== null) window.clearTimeout(walletTimerRef.current)
              setWalletToast(null)
              router.push('/wallet')
            }}
          >
            Lihat Dompet
          </button>
        </div>
      </div>
    )
  }

  if (giftToast) {
    const giftAmount = giftToast.amount > 0 ? ` (+${giftToast.amount.toLocaleString('id-ID')} koin)` : ''
    const giftBody = `${giftToast.giftLabel}${giftAmount}`
    return (
      <div
        className="hc-msg-toast hc-msg-toast-rich hc-msg-toast-gift"
        role="status"
        aria-live="polite"
        onClick={() => {
          if (giftTimerRef.current !== null) window.clearTimeout(giftTimerRef.current)
          setGiftToast(null)
          router.push('/wallet')
        }}
      >
        <div className="hc-msg-toast-top">
          <span className="hc-msg-toast-icon hc-msg-toast-icon-gift">
            <Gift size={18} />
          </span>
          <div className="hc-msg-toast-copy">
            <strong>{`🎁 Gift dari ${giftToast.senderName}`}</strong>
            <span>{giftBody}</span>
          </div>
          <button
            type="button"
            className="hc-msg-toast-close"
            aria-label="Tutup notifikasi gift"
            onClick={(e) => {
              e.stopPropagation()
              if (giftTimerRef.current !== null) window.clearTimeout(giftTimerRef.current)
              setGiftToast(null)
            }}
          >
            <X size={15} />
          </button>
        </div>
        <div className="hc-msg-toast-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              if (giftTimerRef.current !== null) window.clearTimeout(giftTimerRef.current)
              setGiftToast(null)
              router.push('/wallet')
            }}
          >
            Lihat Dompet
          </button>
        </div>
      </div>
    )
  }

  if (!toast && groupToast) {
    const grpTitle = groupToast.isMention
      ? `Ditandai di ${groupToast.groupName} · ${groupToast.senderName}`
      : groupToast.isReply
        ? `Balasan grup ${groupToast.groupName} · ${groupToast.senderName}`
        : `Grup ${groupToast.groupName} · ${groupToast.senderName}`
    return (
      <div
        className="hc-msg-toast hc-msg-toast-rich"
        role="status"
        aria-live="polite"
        onClick={() => {
          if (groupTimerRef.current !== null) window.clearTimeout(groupTimerRef.current)
          setGroupToast(null)
          router.push('/groups')
        }}
      >
        <div className="hc-msg-toast-top">
          <span className="hc-msg-toast-icon" style={{ overflow: 'hidden', padding: 0, background: 'transparent' }}>
            <img
              src="/icon-192x192.png"
              alt="Cuit Cuit"
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
            />
          </span>
          <div className="hc-msg-toast-copy">
            <strong>{grpTitle}</strong>
            <span>{groupToast.body}</span>
          </div>
          <button
            type="button"
            className="hc-msg-toast-close"
            aria-label="Tutup notifikasi grup"
            onClick={(e) => {
              e.stopPropagation()
              if (groupTimerRef.current !== null) window.clearTimeout(groupTimerRef.current)
              setGroupToast(null)
            }}
          >
            <X size={15} />
          </button>
        </div>
      </div>
    )
  }

  if (!toast && commentToast) {
    const targetUrl = commentToast.pageSlug
      ? `/community/${encodeURIComponent(commentToast.pageSlug)}`
      : '/community'
    return (
      <div
        className="hc-msg-toast hc-msg-toast-rich"
        role="status"
        aria-live="polite"
        onClick={() => {
          if (commentTimerRef.current !== null) window.clearTimeout(commentTimerRef.current)
          setCommentToast(null)
          router.push(targetUrl)
        }}
      >
        <div className="hc-msg-toast-top">
          <span className="hc-msg-toast-icon" style={{ overflow: 'hidden', padding: 0, background: 'transparent' }}>
            <img
              src="/icon-192x192.png"
              alt="Cuit Cuit"
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
            />
          </span>
          <div className="hc-msg-toast-copy">
            <strong>{commentToast.isMention
              ? `Ditandai di komentar · ${commentToast.commenterName}`
              : commentToast.pageName
                ? `Komen ${commentToast.pageName} · ${commentToast.commenterName}`
                : `Komen status · ${commentToast.commenterName}`}</strong>
            <span>{commentToast.body}</span>
          </div>
          <button
            type="button"
            className="hc-msg-toast-close"
            aria-label="Tutup notifikasi komentar"
            onClick={(e) => {
              e.stopPropagation()
              if (commentTimerRef.current !== null) window.clearTimeout(commentTimerRef.current)
              setCommentToast(null)
            }}
          >
            <X size={15} />
          </button>
        </div>
      </div>
    )
  }

  if (!toast) return null

  return (
    <div
      className="hc-msg-toast hc-msg-toast-rich"
      role="status"
      aria-live="polite"
      onClick={() => {
        if (replyOpen) return
        clearHideTimer()
        setToast(null)
        router.push(`/?chat=${encodeURIComponent(toast.conversationId)}`)
      }}
    >
      <div className="hc-msg-toast-top">
        <span className="hc-msg-toast-icon" style={{ overflow: 'hidden', padding: 0, background: 'transparent' }}>
          <img
            src="/icon-192x192.png"
            alt="Cuit Cuit"
            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
          />
        </span>
        <div className="hc-msg-toast-copy">
          <strong>{toast.isMention ? `Ditandai · ${toast.senderName}` : toast.isReply ? `Balasan chat · ${toast.senderName}` : toast.senderName}</strong>
          <span>{toast.body}</span>
        </div>
        <button
          type="button"
          className="hc-msg-toast-close"
          aria-label="Tutup notifikasi"
          onClick={(e) => {
            e.stopPropagation()
            clearHideTimer()
            setToast(null)
            setReplyOpen(false)
            setReplyText('')
          }}
        >
          <X size={15} />
        </button>
      </div>

      {replyOpen ? (
        <form
          className="hc-msg-toast-reply"
          onSubmit={handleReplySubmit}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Balas"
            autoFocus
            maxLength={4000}
          />
          <button type="submit" disabled={busy || !replyText.trim()} aria-label="Kirim balasan">
            <Send size={14} />
          </button>
        </form>
      ) : (
        <div className="hc-msg-toast-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              clearHideTimer()
              setReplyOpen(true)
            }}
          >
            Balas
          </button>
          <button type="button" disabled={busy} onClick={() => void runAction('mark-read')}>
            Tandai sudah dibaca
          </button>
          <button type="button" disabled={busy} onClick={() => void runAction('mute')}>
            <VolumeX size={12} /> Senyapkan
          </button>
        </div>
      )}
    </div>
  )
}
