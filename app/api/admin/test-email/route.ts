import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { isTrustedAppOrigin } from '@/lib/auth-origin'
import { getMailerDiagnostics, sendTransactionalEmail } from '@/lib/mailer'

function isAdminEmail(email?: string | null): boolean {
  if (!email) return false
  const list = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.trim().toLowerCase())
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * GET /api/admin/test-email
 * Mengecek status konfigurasi Resend / SMTP / Webhook (read-only, khusus admin).
 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 })
  }
  if (!isAdminEmail(session.user.email)) {
    return NextResponse.json({ ok: false, error: 'Akses khusus admin (cek env ADMIN_EMAILS).' }, { status: 403 })
  }

  return NextResponse.json({
    ok: true,
    diagnostics: getMailerDiagnostics(),
    hint: 'Gunakan POST dengan JSON { "to": "email@domain.com" } untuk mengirim email uji coba.',
  })
}

/**
 * POST /api/admin/test-email
 * Mengirim email uji coba (khusus admin, terlindungi dari CSRF GET).
 */
export async function POST(request: Request) {
  if (!(await isTrustedAppOrigin(request))) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 })
  }
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 })
  }
  if (!isAdminEmail(session.user.email)) {
    return NextResponse.json({ ok: false, error: 'Akses khusus admin (cek env ADMIN_EMAILS).' }, { status: 403 })
  }

  const body = (await request.json().catch(() => ({}))) as { to?: string }
  const to = String(body.to ?? '').trim().toLowerCase()
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return NextResponse.json({ ok: false, error: 'Alamat email tujuan tidak valid.' }, { status: 400 })
  }

  const diagnostics = getMailerDiagnostics()
  const nowIso = new Date().toISOString()
  const result = await sendTransactionalEmail({
    to,
    subject: 'Uji Coba Pengiriman Email Cuit Cuit',
    text: `Halo,\n\nIni adalah email uji coba dari Cuit Cuit.\nProvider aktif: ${diagnostics.activeProvider}\nPengirim: ${diagnostics.emailFrom}\nWaktu: ${nowIso}`,
    html: `<div style="font-family:sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="color:#0b8473;margin:0 0 10px;">Uji Coba Email Berhasil</h2>
      <p style="margin:0 0 6px;">Provider aktif: <strong>${escapeHtml(diagnostics.activeProvider)}</strong></p>
      <p style="margin:0 0 6px;">Pengirim: <strong>${escapeHtml(diagnostics.emailFrom)}</strong></p>
      <p style="margin:0;color:#64748b;font-size:12px;">Dikirim pada ${escapeHtml(nowIso)}</p>
    </div>`,
  })

  return NextResponse.json({
    ok: result.sent,
    diagnostics,
    result,
  })
}
