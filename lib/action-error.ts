export function formatActionError(err: unknown, fallback = 'Terjadi kesalahan. Silakan coba lagi.'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  if (!raw) return fallback
  if (
    raw.includes('Minified React error #441') ||
    raw.includes('react.dev/errors/441') ||
    raw.includes('Server Components render')
  ) {
    return fallback
  }
  return raw
}
