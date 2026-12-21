export const RESERVED_USER_SLUGS = new Set([
  'admin',
  'ads',
  'api',
  'app',
  'assets',
  'auth',
  'calls',
  'chat',
  'community',
  'contacts',
  'dashboard',
  'favicon',
  'gift',
  'group',
  'groups',
  'help',
  'home',
  'icon',
  'login',
  'logout',
  'manifest',
  'messages',
  'notifications',
  'page',
  'pages',
  'privacy',
  'profile',
  'public',
  'register',
  'robots',
  'settings',
  'share',
  'sign-in',
  'sign-up',
  'signin',
  'signup',
  'sitemap',
  'static',
  'support',
  'terms',
  'uploads',
  'user',
  'users',
  'wallet',
  '_next',
])

export const RESERVED_COMMUNITY_SLUGS = new Set(['manage', 'share', 'create', 'new'])
export const RESERVED_GROUP_SLUGS = new Set(['manage', 'share', 'create', 'new'])

const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9_-]{1,30}[a-z0-9])$/

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/[-_]{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 32)
}

export function validateUsername(
  raw: string,
  kind: 'user' | 'group' | 'page',
): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = normalizeUsername(raw)
  if (!cleaned) {
    if (kind === 'page') {
      return { ok: false, error: 'Username halaman wajib diisi.' }
    }
    return { ok: true, value: '' }
  }

  if (cleaned.length < 3 || cleaned.length > 32) {
    return { ok: false, error: 'Username harus terdiri dari 3–32 karakter.' }
  }

  if (!USERNAME_REGEX.test(cleaned)) {
    return {
      ok: false,
      error: 'Username hanya boleh berisi huruf kecil, angka, tanda hubung (-), atau garis bawah (_), dan tidak boleh diawali/diakhiri simbol.',
    }
  }

  if (kind === 'user' && RESERVED_USER_SLUGS.has(cleaned)) {
    return { ok: false, error: `Username "${cleaned}" tidak dapat digunakan karena dicadangkan oleh sistem.` }
  }
  if (kind === 'page' && RESERVED_COMMUNITY_SLUGS.has(cleaned)) {
    return { ok: false, error: `Username halaman "${cleaned}" tidak dapat digunakan karena dicadangkan oleh sistem.` }
  }
  if (kind === 'group' && RESERVED_GROUP_SLUGS.has(cleaned)) {
    return { ok: false, error: `Username grup "${cleaned}" tidak dapat digunakan karena dicadangkan oleh sistem.` }
  }

  return { ok: true, value: cleaned }
}
