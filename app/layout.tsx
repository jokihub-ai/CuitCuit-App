import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { ActiveCallProvider } from '@/components/active-call-provider'
import { AutoBackupScheduler } from '@/components/auto-backup-scheduler'
import { ChatThemeProvider } from '@/components/chat-theme-provider'
import { IncomingCallListener } from '@/components/incoming-call-listener'
import { MessageAlertListener } from '@/components/message-alert-listener'
import { PinLockGate } from '@/components/pin-lock-gate'
import { MotionProvider } from '@/components/motion-provider'
import { HaloAnimationsProvider } from '@/components/halo-animations-provider'
import { BackToDashboardGuard } from '@/components/back-to-dashboard-guard'
import { PullToRefresh } from '@/components/pull-to-refresh'
import { OfflineHistoryGuard } from '@/components/offline-history-guard'
import { AndroidGoogleBridge } from '@/components/android-google-bridge'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: 'CuitCuit — pesan pribadi, terasa lebih dekat',
  description: 'Ruang obrolan pribadi untuk tetap dekat dengan orang-orangmu. Masuk dengan akun Google.',
  applicationName: 'CuitCuit',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light',
  themeColor: '#eaf4fe',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className="bg-background">
      <body className={`${geist.variable} ${geistMono.variable} font-sans antialiased`}>
        <ActiveCallProvider>
          {children}
          <ChatThemeProvider />
          <AutoBackupScheduler />
          <IncomingCallListener />
        </ActiveCallProvider>
        <PinLockGate />
        <MessageAlertListener />
        <MotionProvider />
        <HaloAnimationsProvider />
        <BackToDashboardGuard />
        <PullToRefresh />
        <OfflineHistoryGuard />
        <AndroidGoogleBridge />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
