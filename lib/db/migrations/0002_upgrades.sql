-- Migrasi tambahan v2: Pengaturan grup/halaman ala FB, komisi syarat 60 hari / 50 anggota / view, foto profil, dan rekening terkunci maks. 5

ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "avatarUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "bannerUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "category" text DEFAULT 'Umum' NOT NULL;
ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "privacy" text DEFAULT 'public' NOT NULL;

ALTER TABLE "chat_group_members" ADD COLUMN IF NOT EXISTS "isMuted" boolean DEFAULT false NOT NULL;

ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "avatarUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "bannerUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "category" text DEFAULT 'Komunitas' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "viewCount" integer DEFAULT 0 NOT NULL;

CREATE TABLE IF NOT EXISTS "bank_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "userId" text NOT NULL,
  "bankName" text NOT NULL,
  "accountNumber" text NOT NULL,
  "accountHolder" text NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "bank_accounts_user_idx" ON "bank_accounts" ("userId");

INSERT INTO "app_settings" ("key", "value") VALUES
  ('group_rate_per_active_member', '100'),
  ('page_rate_per_1k_views', '5000')
ON CONFLICT ("key") DO NOTHING;
