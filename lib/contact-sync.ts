export type ContactEntry = {
  name: string
  phone: string
  email: string
}

type PickerContact = { name?: string[]; tel?: string[]; email?: string[] }
type NavigatorWithContacts = Navigator & {
  contacts?: {
    getProperties?: () => Promise<string[]>
    select: (props: string[], opts: { multiple: boolean }) => Promise<PickerContact[]>
  }
}

export function isDeviceContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as NavigatorWithContacts
  return Boolean(nav.contacts && typeof nav.contacts.select === 'function')
}

export async function pickDeviceContacts(): Promise<{
  supported: boolean
  cancelled: boolean
  entries: ContactEntry[]
  error?: string
}> {
  if (typeof navigator === 'undefined') {
    return { supported: false, cancelled: false, entries: [] }
  }
  const nav = navigator as NavigatorWithContacts
  if (!nav.contacts || typeof nav.contacts.select !== 'function') {
    return { supported: false, cancelled: false, entries: [] }
  }

  let requestedProps: string[] = ['name', 'tel', 'email']
  if (typeof nav.contacts.getProperties === 'function') {
    try {
      const supportedProps = await nav.contacts.getProperties()
      if (Array.isArray(supportedProps) && supportedProps.length > 0) {
        const filtered = requestedProps.filter((p) => supportedProps.includes(p))
        if (filtered.length > 0) {
          requestedProps = filtered
        }
      }
    } catch {
      // Gunakan fallback name & tel bila getProperties gagal
      requestedProps = ['name', 'tel']
    }
  }

  try {
    const picked = await nav.contacts.select(requestedProps, { multiple: true })
    if (!Array.isArray(picked) || picked.length === 0) {
      return { supported: true, cancelled: true, entries: [] }
    }
    const entries = normalizePickedContacts(picked)
    return { supported: true, cancelled: false, entries }
  } catch (err) {
    // Beberapa browser/WebView menolak kombinasi 'email' — coba ulang hanya name & tel
    const name = err instanceof Error ? err.name : ''
    if (name === 'AbortError') {
      return { supported: true, cancelled: true, entries: [] }
    }
    if (requestedProps.includes('email')) {
      try {
        const retryPicked = await nav.contacts.select(['name', 'tel'], { multiple: true })
        if (!Array.isArray(retryPicked) || retryPicked.length === 0) {
          return { supported: true, cancelled: true, entries: [] }
        }
        return {
          supported: true,
          cancelled: false,
          entries: normalizePickedContacts(retryPicked),
        }
      } catch (retryErr) {
        const retryName = retryErr instanceof Error ? retryErr.name : ''
        if (retryName === 'AbortError') {
          return { supported: true, cancelled: true, entries: [] }
        }
        return {
          supported: true,
          cancelled: false,
          entries: [],
          error: 'Perangkat tidak dapat membuka daftar kontak. Anda dapat mengimpor file kontak (.vcf/.csv).',
        }
      }
    }
    return {
      supported: true,
      cancelled: false,
      entries: [],
      error: 'Perangkat tidak dapat membuka daftar kontak. Anda dapat mengimpor file kontak (.vcf/.csv).',
    }
  }
}

function normalizePickedContacts(picked: PickerContact[]): ContactEntry[] {
  return picked.flatMap((c) => {
    const displayName = (c.name?.[0] ?? '').trim()
    const tels = (c.tel ?? []).map((t) => t.trim()).filter(Boolean)
    const emails = (c.email ?? []).map((e) => e.trim()).filter(Boolean)

    if (tels.length === 0 && emails.length === 0) {
      return displayName ? [{ name: displayName, phone: '', email: '' }] : []
    }
    if (tels.length > 0) {
      return tels.map((tel, idx) => ({
        name: displayName,
        phone: tel,
        email: idx === 0 ? (emails[0] ?? '') : '',
      }))
    }
    return emails.map((em) => ({ name: displayName, phone: '', email: em }))
  })
}

export async function parseContactFile(file: File): Promise<ContactEntry[]> {
  const text = await file.text()
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.vcf') || text.includes('BEGIN:VCARD')) {
    return parseVCard(text)
  }
  return parseCsvContacts(text)
}

function parseVCard(text: string): ContactEntry[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1)
  const entries: ContactEntry[] = []

  for (const block of blocks) {
    const lines = block.split(/\r?\n/)
    let name = ''
    const tels: string[] = []
    const emails: string[] = []

    for (const line of lines) {
      if (/^END:VCARD/i.test(line.trim())) break
      const colonIdx = line.indexOf(':')
      if (colonIdx === -1) continue
      const key = line.slice(0, colonIdx).toUpperCase()
      const value = line.slice(colonIdx + 1).trim()
      if (!value) continue

      if (key === 'FN' || key.startsWith('FN;')) {
        name = value
      } else if (!name && (key === 'N' || key.startsWith('N;'))) {
        const parts = value.split(';').map((p) => p.trim()).filter(Boolean)
        if (parts.length > 0) name = parts.reverse().join(' ')
      } else if (key === 'TEL' || key.startsWith('TEL;')) {
        tels.push(value)
      } else if (key === 'EMAIL' || key.startsWith('EMAIL;')) {
        emails.push(value)
      }
    }

    if (tels.length > 0) {
      tels.forEach((tel, idx) => {
        entries.push({ name, phone: tel, email: idx === 0 ? (emails[0] ?? '') : '' })
      })
    } else if (emails.length > 0) {
      emails.forEach((email) => entries.push({ name, phone: '', email }))
    } else if (name) {
      entries.push({ name, phone: '', email: '' })
    }
  }

  return entries
}

function parseCsvContacts(text: string): ContactEntry[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return []
  const splitRow = (row: string) =>
    row.split(/[,;]/).map((cell) => cell.replace(/^"|"$/g, '').trim())

  const first = splitRow(lines[0]).map((c) => c.toLowerCase())
  const hasHeader = first.some((c) =>
    ['name', 'nama', 'phone', 'tel', 'nomor', 'hp', 'email', 'e-mail'].some((k) => c.includes(k)),
  )

  let nameIdx = 0
  let phoneIdx = 1
  let emailIdx = 2
  let start = 0

  if (hasHeader) {
    start = 1
    nameIdx = first.findIndex((c) => c.includes('name') || c.includes('nama'))
    phoneIdx = first.findIndex((c) => c.includes('phone') || c.includes('tel') || c.includes('nomor') || c.includes('hp'))
    emailIdx = first.findIndex((c) => c.includes('email') || c.includes('e-mail'))
  }

  const entries: ContactEntry[] = []
  for (let i = start; i < lines.length; i++) {
    const cols = splitRow(lines[i])
    const name = nameIdx >= 0 ? (cols[nameIdx] ?? '') : ''
    const phone = phoneIdx >= 0 ? (cols[phoneIdx] ?? '') : ''
    const email = emailIdx >= 0 ? (cols[emailIdx] ?? '') : ''
    if (name || phone || email) {
      entries.push({ name, phone, email })
    }
  }
  return entries
}
