'use client'

import { type ChangeEvent, useEffect, useState } from 'react'
import { ImagePlus, Palette, RotateCcw, Save, Trash2 } from 'lucide-react'
import {
  applyChatThemeToDocument,
  BG_PATTERN_OPTIONS,
  BUBBLE_RADIUS_MAP,
  buildChatBackgroundImage,
  buildChatBackgroundSize,
  DEFAULT_CHAT_THEME,
  FONT_STYLE_MAP,
  loadChatTheme,
  saveChatTheme,
  THEME_PRESETS,
  type BgPatternId,
  type BubbleShapeId,
  type ChatThemeConfig,
  type FontStyleId,
  type TextWeightId,
} from '@/lib/chat-themes'

export function ChatThemePanel() {
  const [config, setConfig] = useState<ChatThemeConfig>(DEFAULT_CHAT_THEME)
  const [status, setStatus] = useState('')

  useEffect(() => {
    setConfig(loadChatTheme())
  }, [])

  function update(patch: Partial<ChatThemeConfig>, markCustom = true) {
    setStatus('')
    setConfig((prev) => {
      const next: ChatThemeConfig = {
        ...prev,
        ...patch,
        presetId: markCustom ? 'custom' : (patch.presetId ?? prev.presetId),
      }
      applyChatThemeToDocument(next)
      return next
    })
  }

  function applyPreset(presetId: string) {
    const found = THEME_PRESETS.find((t) => t.id === presetId)
    if (!found) return
    setStatus('')
    const next = { ...found.config }
    setConfig(next)
    applyChatThemeToDocument(next)
  }

  function handleSave() {
    saveChatTheme(config)
    setStatus('Tema & tampilan chat berhasil disimpan untuk akun Anda di perangkat ini.')
  }

  function handleReset() {
    const next = { ...DEFAULT_CHAT_THEME }
    setConfig(next)
    saveChatTheme(next)
    setStatus('Tema dikembalikan ke bawaan Cuit Cuit (Emerald Segar).')
  }

  function handleWallpaperUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 1.5 * 1024 * 1024) {
      setStatus('Ukuran gambar wallpaper maksimal 1,5 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        update({ chatWallpaperDataUrl: reader.result })
        setStatus('Wallpaper dimuat. Klik Simpan Tema untuk menerapkan permanen.')
      }
    }
    reader.readAsDataURL(file)
  }

  const previewBgImage = buildChatBackgroundImage(config)
  const previewBgSize = buildChatBackgroundSize(config)

  return (
    <div className="hc-card hc-field-stack" style={{ marginTop: 16 }}>
      <h3>
        <Palette size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
        Tema & Tampilan Chat (10 Tema Pilihan)
      </h3>
      <p className="hc-muted" style={{ margin: 0, fontSize: 13 }}>
        Sesuaikan tema, latar belakang chat, warna gelembung pesan, gaya font, ukuran, dan ketebalan teks sesuai selera.
      </p>

      {/* 10 Theme Presets */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        {THEME_PRESETS.map((preset) => {
          const active = config.presetId === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: 10,
                borderRadius: 12,
                textAlign: 'left',
                cursor: 'pointer',
                background: active ? '#f0fdfa' : '#ffffff',
                border: active ? `2px solid ${preset.config.primaryColor}` : '1px solid var(--border, #e2e8f0)',
              }}
            >
              <div
                style={{
                  height: 40,
                  borderRadius: 8,
                  padding: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  backgroundColor: preset.config.chatBgColor,
                  border: '1px solid rgba(15, 23, 42, 0.08)',
                }}
              >
                <span
                  style={{
                    width: '55%',
                    height: 10,
                    borderRadius: 6,
                    background: preset.config.peerBubbleBg,
                    border: '1px solid rgba(15, 23, 42, 0.08)',
                  }}
                />
                <span
                  style={{
                    width: '60%',
                    height: 10,
                    borderRadius: 6,
                    marginLeft: 'auto',
                    background: preset.config.ownBubbleBg,
                  }}
                />
              </div>
              <strong style={{ fontSize: 13, color: '#0f172a' }}>{preset.name}</strong>
              <small style={{ fontSize: 11, color: '#64748b', lineHeight: 1.25 }}>{preset.description}</small>
            </button>
          )
        })}
      </div>

      {/* Live Preview */}
      <div
        style={{
          borderRadius: 14,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          backgroundColor: config.chatBgColor,
          backgroundImage: previewBgImage,
          backgroundSize: previewBgSize,
          backgroundPosition: 'center',
          border: '1px solid var(--border, #cbd5e1)',
          fontFamily: FONT_STYLE_MAP[config.fontStyle].css,
          fontSize: `${config.fontSizePx}px`,
          fontWeight: config.fontWeight,
        }}
      >
        <div
          style={{
            alignSelf: 'flex-start',
            maxWidth: '78%',
            padding: '8px 12px',
            borderRadius: BUBBLE_RADIUS_MAP[config.bubbleShape].px,
            background: config.peerBubbleBg,
            color: config.peerBubbleText,
            boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
          }}
        >
          Halo! Tema baru Cuit Cuit kamu keren banget.
        </div>
        <div
          style={{
            alignSelf: 'flex-end',
            maxWidth: '78%',
            padding: '8px 12px',
            borderRadius: BUBBLE_RADIUS_MAP[config.bubbleShape].px,
            background: config.ownBubbleBg,
            color: config.ownBubbleText,
            boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
          }}
        >
          Makasih! Bisa atur background, warna, & ukuran teks bebas.
        </div>
      </div>

      {/* Custom Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Warna Latar Belakang Chat</span>
          <input type="color" value={config.chatBgColor} onChange={(e) => update({ chatBgColor: e.target.value })} style={{ width: '100%', height: 36, padding: 2, borderRadius: 8 }} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Pola Background Chat</span>
          <select value={config.chatBgPattern} onChange={(e) => update({ chatBgPattern: e.target.value as BgPatternId })}>
            {BG_PATTERN_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Warna Aksen Utama</span>
          <input type="color" value={config.primaryColor} onChange={(e) => update({ primaryColor: e.target.value })} style={{ width: '100%', height: 36, padding: 2, borderRadius: 8 }} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Warna Gelembung Pesan Saya</span>
          <input type="color" value={config.ownBubbleBg} onChange={(e) => update({ ownBubbleBg: e.target.value })} style={{ width: '100%', height: 36, padding: 2, borderRadius: 8 }} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Warna Teks Pesan Saya</span>
          <input type="color" value={config.ownBubbleText} onChange={(e) => update({ ownBubbleText: e.target.value })} style={{ width: '100%', height: 36, padding: 2, borderRadius: 8 }} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Warna Gelembung Pesan Lawan</span>
          <input type="color" value={config.peerBubbleBg} onChange={(e) => update({ peerBubbleBg: e.target.value })} style={{ width: '100%', height: 36, padding: 2, borderRadius: 8 }} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Warna Teks Pesan Lawan</span>
          <input type="color" value={config.peerBubbleText} onChange={(e) => update({ peerBubbleText: e.target.value })} style={{ width: '100%', height: 36, padding: 2, borderRadius: 8 }} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Gaya Teks (Font)</span>
          <select value={config.fontStyle} onChange={(e) => update({ fontStyle: e.target.value as FontStyleId })}>
            {Object.entries(FONT_STYLE_MAP).map(([id, item]) => (
              <option key={id} value={id}>{item.label}</option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Ukuran Teks Chat: <strong>{config.fontSizePx}px</strong></span>
          <input type="range" min={12} max={20} step={1} value={config.fontSizePx} onChange={(e) => update({ fontSizePx: Number(e.target.value) })} />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Ketebalan Teks</span>
          <select value={config.fontWeight} onChange={(e) => update({ fontWeight: e.target.value as TextWeightId })}>
            <option value="400">Normal</option>
            <option value="500">Sedang (Medium)</option>
            <option value="600">Tebal (Semi-Bold)</option>
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
          <span>Gaya Sudut Gelembung</span>
          <select value={config.bubbleShape} onChange={(e) => update({ bubbleShape: e.target.value as BubbleShapeId })}>
            {Object.entries(BUBBLE_RADIUS_MAP).map(([id, item]) => (
              <option key={id} value={id}>{item.label}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Wallpaper Upload */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <label className="hc-btn-small" style={{ cursor: 'pointer' }}>
          <ImagePlus size={14} /> Unggah Wallpaper Chat
          <input type="file" accept="image/jpeg,image/png,image/webp" className="file-input-hidden" onChange={handleWallpaperUpload} />
        </label>
        {config.chatWallpaperDataUrl && (
          <button type="button" className="hc-btn-small" onClick={() => update({ chatWallpaperDataUrl: '' })}>
            <Trash2 size={14} /> Hapus Wallpaper
          </button>
        )}
      </div>

      {status && <div className="hc-alert">{status}</div>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="hc-btn-primary" onClick={handleSave}>
          <Save size={15} /> Simpan Tema & Tampilan
        </button>
        <button type="button" className="hc-btn-small" onClick={handleReset}>
          <RotateCcw size={14} /> Reset Default
        </button>
      </div>
    </div>
  )
}
