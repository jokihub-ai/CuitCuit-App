import nodemailer from 'nodemailer'

/**
 * Helper pengiriman email transaksional (verifikasi pendaftaran & reset password).
 *
 * Prioritas provider yang didukung melalui Environment Variables:
 * 1. Resend API (direkomendasikan):
 *    - RESEND_API_KEY (wajib, diawali "re_...")
 *    - EMAIL_FROM (atau alias RESEND_FROM / RESEND_FROM_EMAIL)
 *      Contoh: "Cuit Cuit <noreply@domainanda.com>" (domain harus Verified di Resend)
 *
 * 2. SMTP (opsional: Gmail App Password / cPanel / Brevo / Mailgun):
 *    - SMTP_SERVICE (contoh: "gmail") atau SMTP_HOST + SMTP_PORT
 *    - SMTP_USER, SMTP_PASS, EMAIL_FROM
 *
 * 3. Webhook relay kustom (opsional):
 *    - EMAIL_WEBHOOK_URL (+ optional EMAIL_WEBHOOK_SECRET)
 */

export type SendEmailInput = {
  to: string
  subject: string
  html: string
  text: string
}

export type MailerDiagnostics = {
  activeProvider: 'resend' | 'smtp' | 'webhook' | 'none'
  resendConfigured: boolean
  resendKeyLooksValid: boolean
  emailFrom: string
  usingDefaultResendFrom: boolean
  smtpConfigured: boolean
  webhookConfigured: boolean
}

function cleanEnv(raw?: string | null): string {
  if (!raw) return ''
  let val = raw.trim()
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim()
  }
  return val
}

function getConfiguredFrom(): { value: string; isDefaultResend: boolean } {
  const from =
    cleanEnv(process.env.EMAIL_FROM) ||
    cleanEnv(process.env.RESEND_FROM) ||
    cleanEnv(process.env.RESEND_FROM_EMAIL)
  if (from) return { value: from, isDefaultResend: /@resend\.dev\b/i.test(from) }
  return { value: 'Cuit Cuit <onboarding@resend.dev>', isDefaultResend: true }
}

export function getMailerDiagnostics(): MailerDiagnostics {
  const resendKey = cleanEnv(process.env.RESEND_API_KEY)
  const smtpService = cleanEnv(process.env.SMTP_SERVICE)
  const smtpHost = cleanEnv(process.env.SMTP_HOST)
  const smtpUser = cleanEnv(process.env.SMTP_USER)
  const smtpPass = cleanEnv(process.env.SMTP_PASS)
  const webhookUrl = cleanEnv(process.env.EMAIL_WEBHOOK_URL)
  const fromInfo = getConfiguredFrom()

  const resendConfigured = Boolean(resendKey)
  const smtpConfigured = Boolean(smtpUser && smtpPass && (smtpHost || smtpService))
  const webhookConfigured = Boolean(webhookUrl)

  const activeProvider = resendConfigured
    ? 'resend'
    : smtpConfigured
      ? 'smtp'
      : webhookConfigured
        ? 'webhook'
        : 'none'

  return {
    activeProvider,
    resendConfigured,
    resendKeyLooksValid: resendKey.startsWith('re_'),
    emailFrom: fromInfo.value,
    usingDefaultResendFrom: fromInfo.isDefaultResend,
    smtpConfigured,
    webhookConfigured,
  }
}

let smtpTransport: nodemailer.Transporter | null = null
let smtpTransportKey = ''

function getSmtpTransport(): { transporter: nodemailer.Transporter; defaultFrom: string } | null {
  const service = cleanEnv(process.env.SMTP_SERVICE)
  const host = cleanEnv(process.env.SMTP_HOST)
  const user = cleanEnv(process.env.SMTP_USER)
  const pass = cleanEnv(process.env.SMTP_PASS)
  const portRaw = cleanEnv(process.env.SMTP_PORT)
  const secureRaw = cleanEnv(process.env.SMTP_SECURE).toLowerCase()

  if (!user || !pass || (!host && !service)) {
    return null
  }

  const port = portRaw ? Number(portRaw) : secureRaw === 'false' ? 587 : 465
  const secure = secureRaw ? secureRaw === 'true' : port === 465
  const key = `${service}|${host}|${port}|${secure}|${user}|${pass.length}`

  if (!smtpTransport || smtpTransportKey !== key) {
    smtpTransport = service
      ? nodemailer.createTransport({
          service,
          auth: { user, pass },
        })
      : nodemailer.createTransport({
          host,
          port,
          secure,
          auth: { user, pass },
        })
    smtpTransportKey = key
  }

  const defaultFrom = user.includes('@') ? `Cuit Cuit <${user}>` : 'Cuit Cuit <no-reply@localhost>'
  return { transporter: smtpTransport, defaultFrom }
}

export async function sendTransactionalEmail(
  input: SendEmailInput,
): Promise<{ sent: boolean; provider: string; id?: string; error?: string }> {
  const { value: configuredFrom, isDefaultResend } = getConfiguredFrom()
  let lastError = ''

  // 1. Resend API (prioritas utama)
  const resendKey = cleanEnv(process.env.RESEND_API_KEY)
  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: configuredFrom,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      })
      const rawBody = await res.text().catch(() => '')
      if (res.ok) {
        let emailId: string | undefined
        try {
          const parsed = JSON.parse(rawBody) as { id?: string }
          emailId = parsed?.id
        } catch {
          // abaikan error parse
        }
        console.info(`[mailer] Resend OK -> ${input.to} (id=${emailId ?? 'n/a'}, from=${configuredFrom})`)
        return { sent: true, provider: 'resend', id: emailId }
      }

      lastError = `Resend HTTP ${res.status}: ${rawBody}`
      if (res.status === 403 && isDefaultResend) {
        lastError += ' — Hint: onboarding@resend.dev hanya bisa kirim ke email akun Resend Anda. Verifikasi domain di Resend lalu isi EMAIL_FROM.'
      }
      console.error('[mailer] Resend error:', lastError)
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
      console.error('[mailer] Resend fetch failed:', lastError)
    }
  }

  // 2. SMTP (Gmail App Password / cPanel / Brevo / dll)
  const smtp = getSmtpTransport()
  if (smtp) {
    const customFrom =
      cleanEnv(process.env.EMAIL_FROM) ||
      cleanEnv(process.env.RESEND_FROM) ||
      cleanEnv(process.env.RESEND_FROM_EMAIL)
    const from = customFrom || smtp.defaultFrom
    try {
      const info = await smtp.transporter.sendMail({
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      })
      console.info(`[mailer] SMTP OK -> ${input.to} (id=${info.messageId ?? 'n/a'})`)
      return { sent: true, provider: 'smtp', id: info.messageId }
    } catch (err) {
      lastError = `SMTP error: ${err instanceof Error ? err.message : String(err)}`
      console.error('[mailer]', lastError)
    }
  }

  // 3. Generic Webhook Relay
  const webhookUrl = cleanEnv(process.env.EMAIL_WEBHOOK_URL)
  if (webhookUrl) {
    try {
      const secret = cleanEnv(process.env.EMAIL_WEBHOOK_SECRET)
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        },
        body: JSON.stringify({
          from: configuredFrom,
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
      lastError = `Webhook HTTP ${res.status}: ${errText}`
      console.error('[mailer]', lastError)
    } catch (err) {
      lastError = `Webhook error: ${err instanceof Error ? err.message : String(err)}`
      console.error('[mailer]', lastError)
    }
  }

  if (process.env.NODE_ENV === 'development') {
    console.info(
      `[mailer:fallback:dev] Email gagal atau belum dikonfigurasi (lastError=${lastError || 'none'}).\nTo: ${input.to}\nSubject: ${input.subject}\nText:\n${input.text}`,
    )
  } else {
    console.warn(
      `[mailer:fallback] Email gagal atau belum dikonfigurasi (lastError=${lastError || 'none'}).`,
    )
  }
  return { sent: false, provider: 'log', error: lastError || 'Provider email belum dikonfigurasi.' }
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
