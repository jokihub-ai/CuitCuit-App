# Cuit Cuit — Full Features (Siap Deploy)

## Fitur yang Tersedia
- Daftar & login **email + kata sandi manual** (`/sign-up`, `/sign-in`) dan Google OAuth
- **Sinkron kontak ponsel** (`/contacts`) via Contact Picker API + tambah manual
- **Panggilan suara & video** langsung di header chat (dengan log panggilan)
- **Mode silent** untuk chat pribadi dan grup
- **Halaman / Fans Page** (`/community` & `/community/[slug]`)
- **Pengaturan ala WhatsApp** (`/settings`: profil, privasi, notifikasi, mode senyap global, ukuran teks, Enter untuk kirim)
- **Komisi login harian** yang dapat diatur admin (`/admin` & klaim di `/wallet`)
- **Komisi grup & fans page aktif** (klaim di `/wallet`)
- **Deposit & Penarikan** dengan persetujuan admin (`/wallet` & `/admin`)
- **Transfer antar pengguna / Gift** (`/wallet` & tombol Gift di chat)
- **Pasang iklan teks** yang tampil di halaman pribadi/chat, grup, atau fans page (`/ads`)

## Langkah Deploy
1. **Jalankan migrasi database** sekali di PostgreSQL (Neon / Supabase / Vercel Postgres):
   Salin & jalankan isi file `lib/db/migrations/0001_features.sql`.
2. **Atur Environment Variables di Vercel** (lihat `.env.example`):
   - `DATABASE_URL`
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL`
   - `ADMIN_EMAILS` (email admin dipisahkan koma untuk akses `/admin`)
   - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (opsional)
3. **Push ke GitHub dengan email pemilik akun Vercel** (agar tidak diblokir paket Hobby), atau jalankan `npx vercel --prod`.
