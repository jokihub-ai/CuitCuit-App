import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { getMailerDiagnostics, sendTransactionalEmail } from '@/lib/mailer'

function isAdminEmail(email?: string | null): boolean {
  if (!email) return false
  const list = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.trim().toLowerCase())
}

/**
 * GET /api/admin/test-email
 * Mengecek status konfigurasi Resend / SMTP / Webhook (khusus admin).
 *
 * GET /api/admin/test-email?to=email@domain.com
 * Mengirim email uji coba dan mengembalikan respons langsung dari Resend.
 */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Silakan login terlebih dahulu.' }, { status: 401 })
  }
  if (!isAdminEmail(session.user.email)) {
    return NextResponse.json({ ok: false, error: 'Akses khusus admin (cek env ADMIN_EMAILS).' }, { status: 403 })
  }

  const diagnostics = getMailerDiagnostics()
  const { searchParams } = new URL(request.url)
  const to = (searchParams.get('to') || '').trim().toLowerCase()

  if (!to) {
    return NextResponse.json({
      ok: true,
      diagnostics,
      hint: 'Tambahkan ?to=emailanda@domain.com pada URL untuk mengirim email uji coba.',
    })
  }

  const result = await sendTransactionalEmail({
    to,
    subject: 'Uji Coba Pengiriman Email Cuit Cuit (Resend)',
    text: `Halo,\n\nIni adalah email uji coba dari Cuit Cuit.\nProvider aktif: ${diagnostics.activeProvider}\nPengirim: ${diagnostics.emailFrom}\nWaktu: ${new Date().toISOString()}`,
    html: `<div style="font-family:sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="color:#0b8473;margin:0 0 10px;">Uji Coba Email Berhasil</h2>
      <p style="margin:0 0 6px;">Provider aktif: <strong>${diagnostics.activeProvider}</strong></p>
      <p style="margin:0 0 6px;">Pengirim: <strong>${diagnostics.emailFrom}</strong></p>
      <p style="margin:0;color:#64748b;font-size:12px;">Dikirim pada ${new Date().toISOString()}</p>
    </div>`,
  })

  return NextResponse.json({
    ok: result.sent,
    diagnostics,
    result,
  })
}
