# HaloChat (Siap Deploy)

Versi ini sudah menyertakan fitur **daftar dan login menggunakan email & kata sandi manual** (`/sign-up` dan `/sign-in`), di samping login Google.

## Environment Variables di Vercel
Salin daftar dari `.env.example` ke **Vercel → Project Settings → Environment Variables**:
- `DATABASE_URL` (wajib)
- `BETTER_AUTH_SECRET` (wajib — buat string acak panjang)
- `BETTER_AUTH_URL` (URL domain produksi Vercel Anda)
- `BETTER_AUTH_TRUSTED_ORIGINS` (opsional)
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (opsional, jika login Google dipakai)

## Menjalankan & Deploy
```bash
pnpm install
pnpm build
```

### Agar deploy Vercel Hobby tidak diblokir
Sebelum melakukan `git commit` dan `git push`, pastikan email Git lokal sama dengan akun GitHub pemilik proyek Vercel:
```bash
git config user.name "Nama GitHub Anda"
git config user.email "email-github-terverifikasi@contoh.com"
git add .
git commit -m "feat: add manual email sign-up and sign-in"
git push
```
Atau deploy langsung menggunakan Vercel CLI:
```bash
npx vercel --prod
```
