'use client'

import { useState } from 'react'
import { Smile } from 'lucide-react'

const EMOJIS = [
  '😀', '😄', '😁', '😂', '🤣', '😊', '😍', '🥰',
  '😘', '😎', '🤔', '😅', '😢', '😭', '😡', '😴',
  '👍', '👎', '👏', '🙌', '🙏', '🤝', '💪', '👌',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🔥', '✨',
  '🎉', '🎊', '🎁', '☕', '🌸', '⭐', '👑', '💯',
]

export function EmojiPickerButton({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [open, setOpen] = useState(false)

  return (
    <div style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        className="composer-tool"
        aria-label="Pilih emoji"
        title="Pilih emoji"
        onClick={() => setOpen((v) => !v)}
      >
        <Smile size={19} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Daftar emoji"
          className="emoji-picker-popover"
        >
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onSelect(emoji)
                setOpen(false)
              }}
              style={{
                border: 0,
                background: 'transparent',
                fontSize: 20,
                padding: 4,
                borderRadius: 8,
                cursor: 'pointer',
                lineHeight: 1,
              }}
              aria-label={`Emoji ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
