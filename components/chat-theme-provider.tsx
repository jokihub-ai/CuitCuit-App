'use client'

import { useEffect } from 'react'
import {
  applyChatThemeToDocument,
  CHAT_THEME_EVENT,
  CHAT_THEME_STORAGE_KEY,
  loadChatTheme,
  type ChatThemeConfig,
} from '@/lib/chat-themes'

export function ChatThemeProvider() {
  useEffect(() => {
    applyChatThemeToDocument(loadChatTheme())

    function handleCustom(e: Event) {
      const custom = e as CustomEvent<ChatThemeConfig>
      if (custom.detail) applyChatThemeToDocument(custom.detail)
      else applyChatThemeToDocument(loadChatTheme())
    }

    function handleStorage(e: StorageEvent) {
      if (e.key === CHAT_THEME_STORAGE_KEY) {
        applyChatThemeToDocument(loadChatTheme())
      }
    }

    window.addEventListener(CHAT_THEME_EVENT, handleCustom)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener(CHAT_THEME_EVENT, handleCustom)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  return null
}
