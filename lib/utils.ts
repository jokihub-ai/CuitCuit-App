import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function maskEmail(email: string): string {
  const trimmed = (email ?? '').trim()
  if (!trimmed) return ''
  // Already masked (e.g. from server action)
  if (trimmed.includes('*******')) return trimmed
  const prefix = trimmed.slice(0, Math.min(2, trimmed.length))
  const lastDot = trimmed.lastIndexOf('.')
  if (lastDot > 2 && lastDot < trimmed.length - 1) {
    const tld = trimmed.slice(lastDot + 1)
    return `${prefix}*******${tld}`
  }
  return `${prefix}*******`
}
