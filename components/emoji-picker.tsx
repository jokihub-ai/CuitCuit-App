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
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 8px)',
            left: 0,
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: 14,
            boxShadow: '0 10px 28px rgba(0,0,0,0.12)',
            padding: 8,
            display: 'grid',
            gridTemplateColumns: 'repeat(8, 1fr)',
            gap: 4,
            zIndex: 60,
            width: 264,
          }}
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
