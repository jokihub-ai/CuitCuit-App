/**
 * Helper pengiriman email transaksional (verifikasi pendaftaran & reset password).
 *
 * Konfigurasi yang didukung melalui Environment Variables:
 * - RESEND_API_KEY (+ optional EMAIL_FROM, default: "Cuit Cuit <onboarding@resend.dev>")
 * - EMAIL_WEBHOOK_URL (+ optional EMAIL_WEBHOOK_SECRET) untuk relay SMTP/API kustom
 *
 * Bila belum dikonfigurasi, email dicatat ke server log agar alur aplikasi tetap berjalan.
 */

export type SendEmailInput = {
  to: string
  subject: string
  html: string
  text: string
}

export async function sendTransactionalEmail(input: SendEmailInput): Promise<{ sent: boolean; provider: string }> {
  const from = (process.env.EMAIL_FROM || 'Cuit Cuit <onboarding@resend.dev>').trim()
  const resendKey = (process.env.RESEND_API_KEY || '').trim()
  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim()

  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      })
      if (res.ok) {
        return { sent: true, provider: 'resend' }
      }
      const errText = await res.text().catch(() => '')
      console.error('[mailer] Resend error:', res.status, errText)
    } catch (err) {
      console.error('[mailer] Resend fetch failed:', err)
    }
  }

  if (webhookUrl) {
    try {
      const secret = (process.env.EMAIL_WEBHOOK_SECRET || '').trim()
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        },
        body: JSON.stringify({
          from,
          to: input.to,
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      })
      if (res.ok) {
        return { sent: true, provider: 'webhook' }
      }
      const errText = await res.text().catch(() => '')
      console.error('[mailer] Webhook error:', res.status, errText)
    } catch (err) {
      console.error('[mailer] Webhook fetch failed:', err)
    }
  }

  console.info(
    `[mailer:fallback] Email belum dikonfigurasi (set RESEND_API_KEY atau EMAIL_WEBHOOK_URL).\nTo: ${input.to}\nSubject: ${input.subject}\nText:\n${input.text}`,
  )
  return { sent: false, provider: 'log' }
}

export function buildVerificationEmailContent(params: { name?: string | null; url: string }) {
  const displayName = (params.name || 'Pengguna Cuit Cuit').trim()
  const subject = 'Konfirmasi Pendaftaran Akun Cuit Cuit'
  const text = [
    `Halo ${displayName},`,
    '',
    'Terima kasih telah mendaftar di Cuit Cuit.',
    'Klik tautan berikut untuk mengonfirmasi alamat email Anda:',
    params.url,
    '',
    'Jika Anda tidak merasa mendaftar, abaikan email ini.',
  ].join('\n')
  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;color:#0f172a;">
      <h2 style="margin:0 0 12px;color:#0b8473;">Konfirmasi Email Cuit Cuit</h2>
      <p style="margin:0 0 12px;line-height:1.6;">Halo <strong>${escapeHtml(displayName)}</strong>,</p>
      <p style="margin:0 0 18px;line-height:1.6;">Terima kasih telah mendaftar di <strong>Cuit Cuit</strong>. Silakan tekan tombol di bawah untuk mengonfirmasi pendaftaran Anda dan mulai masuk ke aplikasi.</p>
      <p style="margin:0 0 20px;">
        <a href="${escapeHtml(params.url)}" style="display:inline-block;background:#0b8473;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">Konfirmasi Email</a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;color:#64748b;word-break:break-all;">Atau salin tautan ini ke browser Anda:<br/>${escapeHtml(params.url)}</p>
      <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">Jika Anda tidak merasa mendaftar di Cuit Cuit, abaikan email ini.</p>
    </div>
  `
  return { subject, text, html }
}

export function buildResetPasswordEmailContent(params: { name?: string | null; url: string }) {
  const displayName = (params.name || 'Pengguna Cuit Cuit').trim()
  const subject = 'Reset Kata Sandi Akun Cuit Cuit'
  const text = [
    `Halo ${displayName},`,
    '',
    'Kami menerima permintaan untuk mengatur ulang kata sandi akun Cuit Cuit Anda.',
    'Klik tautan berikut untuk membuat kata sandi baru:',
    params.url,
    '',
    'Jika Anda tidak meminta reset kata sandi, abaikan email ini.',
  ].join('\n')
  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;color:#0f172a;">
      <h2 style="margin:0 0 12px;color:#0b8473;">Reset Kata Sandi</h2>
      <p style="margin:0 0 12px;line-height:1.6;">Halo <strong>${escapeHtml(displayName)}</strong>,</p>
      <p style="margin:0 0 18px;line-height:1.6;">Kami menerima permintaan untuk mengatur ulang kata sandi akun <strong>Cuit Cuit</strong> Anda. Tekan tombol di bawah untuk membuat kata sandi baru.</p>
      <p style="margin:0 0 20px;">
        <a href="${escapeHtml(params.url)}" style="display:inline-block;background:#0b8473;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">Atur Ulang Kata Sandi</a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;color:#64748b;word-break:break-all;">Atau salin tautan ini ke browser Anda:<br/>${escapeHtml(params.url)}</p>
      <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">Jika Anda tidak meminta reset kata sandi, abaikan email ini. Akun Anda tetap aman.</p>
    </div>
  `
  return { subject, text, html }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
