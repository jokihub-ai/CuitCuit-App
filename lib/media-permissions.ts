export function describeMediaError(err: unknown, needVideo: boolean): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Akses mikrofon/kamera memerlukan koneksi HTTPS yang aman.'
  }

  const name = err instanceof DOMException
    ? err.name
    : (err as { name?: string } | null)?.name ?? ''

  const target = needVideo ? 'mikrofon & kamera' : 'mikrofon'

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return `Izin ${target} ditolak. Ketuk ikon gembok di bilah alamat browser, ubah izin menjadi Izinkan, lalu ketuk Coba Lagi.`
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return `Perangkat ${target} tidak ditemukan. Pastikan perangkat terhubung dan aktif.`
    case 'NotReadableError':
    case 'TrackStartError':
      return `${target} sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.`
    case 'OverconstrainedError':
      return `Pengaturan ${target} tidak didukung perangkat ini.`
    case 'SecurityError':
      return `Browser memblokir akses ${target} karena kebijakan keamanan.`
    default:
      return `Izin ${target} belum tersedia. Periksa pengaturan izin browser Anda lalu coba lagi.`
  }
}
