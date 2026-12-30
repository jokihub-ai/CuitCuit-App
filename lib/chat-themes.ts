export type FontStyleId = 'sans' | 'serif' | 'rounded' | 'mono'
export type BgPatternId = 'none' | 'gradient' | 'dots' | 'grid' | 'diagonal'
export type BubbleShapeId = 'classic' | 'round' | 'sharp'
export type TextWeightId = '400' | '500' | '600'

export type ChatThemeConfig = {
  presetId: string
  primaryColor: string
  chatBgColor: string
  chatBgPattern: BgPatternId
  chatWallpaperDataUrl: string
  ownBubbleBg: string
  ownBubbleText: string
  peerBubbleBg: string
  peerBubbleText: string
  fontStyle: FontStyleId
  fontSizePx: number
  fontWeight: TextWeightId
  bubbleShape: BubbleShapeId
}

export type ThemePreset = {
  id: string
  name: string
  description: string
  config: ChatThemeConfig
}

export const FONT_STYLE_MAP: Record<FontStyleId, { label: string; css: string }> = {
  sans: { label: 'Sans Modern', css: "var(--font-geist), 'Segoe UI', system-ui, sans-serif" },
  serif: { label: 'Serif Elegan', css: "Georgia, 'Times New Roman', serif" },
  rounded: { label: 'Bulat Santai', css: "'Trebuchet MS', 'Comic Sans MS', ui-rounded, sans-serif" },
  mono: { label: 'Monospace', css: "var(--font-geist-mono), ui-monospace, SFMono-Regular, monospace" },
}

export const BUBBLE_RADIUS_MAP: Record<BubbleShapeId, { label: string; px: string }> = {
  classic: { label: 'Klasik (14px)', px: '14px' },
  round: { label: 'Membulat (22px)', px: '22px' },
  sharp: { label: 'Tajam (6px)', px: '6px' },
}

export const BG_PATTERN_OPTIONS: Array<{ id: BgPatternId; label: string }> = [
  { id: 'none', label: 'Polos' },
  { id: 'gradient', label: 'Gradasi Lembut' },
  { id: 'dots', label: 'Titik-titik' },
  { id: 'grid', label: 'Kotak Halus' },
  { id: 'diagonal', label: 'Garis Miring' },
]

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'sky-modern',
    name: 'Langit Elegan',
    description: 'Biru langit modern dengan nuansa kaca lembut',
    config: {
      presetId: 'sky-modern',
      primaryColor: '#0ea5e9',
      chatBgColor: '#eef6ff',
      chatBgPattern: 'gradient',
      chatWallpaperDataUrl: '',
      ownBubbleBg: 'linear-gradient(135deg, #35b9f7 0%, #0ea5e9 55%, #0284c7 100%)',
      ownBubbleText: '#ffffff',
      peerBubbleBg: 'rgba(255, 255, 255, 0.88)',
      peerBubbleText: '#0f1d2e',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'round',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald Segar',
    description: 'Hijau toska lembut bawaan Cuit Cuit',
    config: {
      presetId: 'emerald',
      primaryColor: '#0f766e',
      chatBgColor: '#f3f8f7',
      chatBgPattern: 'dots',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#d8f3ec',
      ownBubbleText: '#0f2f2b',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#1e293b',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'classic',
    },
  },
  {
    id: 'ocean',
    name: 'Biru Samudra',
    description: 'Segar dan modern bernuansa laut',
    config: {
      presetId: 'ocean',
      primaryColor: '#0284c7',
      chatBgColor: '#eff6ff',
      chatBgPattern: 'gradient',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#0284c7',
      ownBubbleText: '#ffffff',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#0f172a',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'round',
    },
  },
  {
    id: 'sunset',
    name: 'Senja Hangat',
    description: 'Koral dan oranye senja yang akrab',
    config: {
      presetId: 'sunset',
      primaryColor: '#ea580c',
      chatBgColor: '#fff7ed',
      chatBgPattern: 'gradient',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#fed7aa',
      ownBubbleText: '#431407',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#292524',
      fontStyle: 'rounded',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'round',
    },
  },
  {
    id: 'lavender',
    name: 'Lavender Tenang',
    description: 'Ungu pastel lembut dan elegan',
    config: {
      presetId: 'lavender',
      primaryColor: '#7c3aed',
      chatBgColor: '#f5f3ff',
      chatBgPattern: 'dots',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#7c3aed',
      ownBubbleText: '#ffffff',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#1e1b4b',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'classic',
    },
  },
  {
    id: 'sakura',
    name: 'Sakura Pastel',
    description: 'Merah muda manis dan ceria',
    config: {
      presetId: 'sakura',
      primaryColor: '#db2777',
      chatBgColor: '#fdf2f8',
      chatBgPattern: 'diagonal',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#fbcfe8',
      ownBubbleText: '#500724',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#3f1d2b',
      fontStyle: 'rounded',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'round',
    },
  },
  {
    id: 'midnight',
    name: 'Malam Gelap',
    description: 'Gelap nyaman di mata saat malam',
    config: {
      presetId: 'midnight',
      primaryColor: '#14b8a6',
      chatBgColor: '#0f172a',
      chatBgPattern: 'dots',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#0f766e',
      ownBubbleText: '#f0fdfa',
      peerBubbleBg: '#1e293b',
      peerBubbleText: '#e2e8f0',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'classic',
    },
  },
  {
    id: 'forest',
    name: 'Hutan Pinus',
    description: 'Hijau alam tenang dan sejuk',
    config: {
      presetId: 'forest',
      primaryColor: '#15803d',
      chatBgColor: '#f0fdf4',
      chatBgPattern: 'grid',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#166534',
      ownBubbleText: '#f0fdf4',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#14532d',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'classic',
    },
  },
  {
    id: 'mocha',
    name: 'Kopi Mocha',
    description: 'Nuansa krem cokelat klasik hangat',
    config: {
      presetId: 'mocha',
      primaryColor: '#92400e',
      chatBgColor: '#faf5ef',
      chatBgPattern: 'diagonal',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#78350f',
      ownBubbleText: '#fffbeb',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#451a03',
      fontStyle: 'serif',
      fontSizePx: 15,
      fontWeight: '400',
      bubbleShape: 'classic',
    },
  },
  {
    id: 'amber',
    name: 'Emas Amber',
    description: 'Kuning madu cerah penuh energi',
    config: {
      presetId: 'amber',
      primaryColor: '#d97706',
      chatBgColor: '#fffbeb',
      chatBgPattern: 'dots',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#fde68a',
      ownBubbleText: '#451a03',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#292524',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '500',
      bubbleShape: 'round',
    },
  },
  {
    id: 'minimal',
    name: 'Abu Minimalis',
    description: 'Monokrom bersih dan fokus',
    config: {
      presetId: 'minimal',
      primaryColor: '#334155',
      chatBgColor: '#f8fafc',
      chatBgPattern: 'none',
      chatWallpaperDataUrl: '',
      ownBubbleBg: '#1e293b',
      ownBubbleText: '#f8fafc',
      peerBubbleBg: '#ffffff',
      peerBubbleText: '#0f172a',
      fontStyle: 'sans',
      fontSizePx: 14,
      fontWeight: '400',
      bubbleShape: 'sharp',
    },
  },
]

export const DEFAULT_CHAT_THEME: ChatThemeConfig = { ...THEME_PRESETS[0].config }
export const CHAT_THEME_STORAGE_KEY = 'celoteh_chat_theme_v2'
export const CHAT_THEME_EVENT = 'celoteh-theme-updated'

export function buildChatBackgroundImage(config: ChatThemeConfig): string {
  if (config.chatWallpaperDataUrl) {
    return `url("${config.chatWallpaperDataUrl}")`
  }
  switch (config.chatBgPattern) {
    case 'gradient':
      return `linear-gradient(155deg, ${config.chatBgColor} 0%, ${config.primaryColor}1a 100%)`
    case 'dots':
      return `radial-gradient(${config.primaryColor}26 1.25px, transparent 1.25px)`
    case 'grid':
      return `linear-gradient(to right, ${config.primaryColor}14 1px, transparent 1px), linear-gradient(to bottom, ${config.primaryColor}14 1px, transparent 1px)`
    case 'diagonal':
      return `repeating-linear-gradient(135deg, ${config.primaryColor}12, ${config.primaryColor}12 2px, transparent 2px, transparent 14px)`
    default:
      return 'none'
  }
}

export function buildChatBackgroundSize(config: ChatThemeConfig): string {
  if (config.chatWallpaperDataUrl) return 'cover'
  switch (config.chatBgPattern) {
    case 'dots':
      return '20px 20px'
    case 'grid':
      return '24px 24px'
    default:
      return 'auto'
  }
}

export function loadChatTheme(): ChatThemeConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_CHAT_THEME }
  try {
    const raw = window.localStorage.getItem(CHAT_THEME_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CHAT_THEME }
    const parsed = JSON.parse(raw) as Partial<ChatThemeConfig>
    return {
      ...DEFAULT_CHAT_THEME,
      ...parsed,
      fontSizePx: Math.min(20, Math.max(12, Number(parsed.fontSizePx) || DEFAULT_CHAT_THEME.fontSizePx)),
    }
  } catch {
    return { ...DEFAULT_CHAT_THEME }
  }
}

export function applyChatThemeToDocument(config: ChatThemeConfig) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.style.setProperty('--ct-primary', config.primaryColor)
  root.style.setProperty('--ct-chat-bg', config.chatBgColor)
  root.style.setProperty('--ct-chat-bg-image', buildChatBackgroundImage(config))
  root.style.setProperty('--ct-chat-bg-size', buildChatBackgroundSize(config))
  root.style.setProperty('--ct-own-bg', config.ownBubbleBg)
  root.style.setProperty('--ct-own-text', config.ownBubbleText)
  root.style.setProperty('--ct-peer-bg', config.peerBubbleBg)
  root.style.setProperty('--ct-peer-text', config.peerBubbleText)
  root.style.setProperty('--ct-font-family', FONT_STYLE_MAP[config.fontStyle]?.css ?? FONT_STYLE_MAP.sans.css)
  root.style.setProperty('--ct-font-size', `${Math.min(20, Math.max(12, config.fontSizePx))}px`)
  root.style.setProperty('--ct-font-weight', config.fontWeight)
  root.style.setProperty('--ct-bubble-radius', BUBBLE_RADIUS_MAP[config.bubbleShape]?.px ?? '14px')
}

export function saveChatTheme(config: ChatThemeConfig) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CHAT_THEME_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // Ignore quota errors (e.g. if wallpaper is large)
  }
  applyChatThemeToDocument(config)
  window.dispatchEvent(new CustomEvent(CHAT_THEME_EVENT, { detail: config }))
}
