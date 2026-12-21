'use client'

import useSWR from 'swr'
import { Clock, LifeBuoy, Mail, MessageCircle, Phone } from 'lucide-react'
import { getSupportContact, type SupportContactInfo } from '@/app/actions/support'

function normalizePhoneForWa(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  return digits
}

export function SupportContactCard({ initial }: { initial?: SupportContactInfo }) {
  const { data } = useSWR<SupportContactInfo>(
    'support-contact',
    () => getSupportContact(),
    { fallbackData: initial, revalidateOnFocus: false },
  )

  const email = data?.email ?? ''
  const phone = data?.phone ?? ''
  const hours = data?.hours ?? ''
  const note = data?.note ?? ''
  const waNumber = normalizePhoneForWa(phone)
  const hasContact = Boolean(email || phone || hours || note)

  return (
    <div className="hc-card hc-field-stack">
      <h3>
        <LifeBuoy size={16} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6 }} />
        Kontak Support
      </h3>
      {!hasContact ? (
        <p className="hc-muted">
          Kontak support belum diatur oleh admin. Silakan periksa kembali nanti.
        </p>
      ) : (
        <>
          {note && <p className="hc-muted" style={{ margin: 0 }}>{note}</p>}
          {hours && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
              <Clock size={15} />
              <span>Jam layanan: <strong>{hours}</strong></span>
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {waNumber && (
              <a
                className="hc-btn-primary"
                href={`https://wa.me/${waNumber}?text=${encodeURIComponent('Halo Support Cuit Cuit, saya membutuhkan bantuan.')}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <MessageCircle size={15} /> Hubungi ({phone})
              </a>
            )}
            {phone && (
              <a
                className="hc-btn-small"
                href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                style={{ textDecoration: 'none' }}
              >
                <Phone size={14} /> Telepon
              </a>
            )}
            {email && (
              <a
                className="hc-btn-small"
                href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Bantuan Cuit Cuit')}`}
                style={{ textDecoration: 'none' }}
              >
                <Mail size={14} /> {email}
              </a>
            )}
          </div>
        </>
      )}
    </div>
  )
}
