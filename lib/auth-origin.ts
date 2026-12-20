import 'server-only'
import { auth } from '@/lib/auth'

export async function isTrustedAppOrigin(request: Request): Promise<boolean> {
  const origin = request.headers.get('origin')
  if (!origin || origin === 'null') return false
  const context = await auth.$context
  return context.trustedOrigins.includes(origin)
}
