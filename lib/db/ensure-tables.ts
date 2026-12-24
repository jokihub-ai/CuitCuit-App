import { pool } from '@/lib/db'

let initPromise: Promise<void> | null = null

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS "user_contacts" (
  "id" text PRIMARY KEY NOT NULL,
  "ownerId" text NOT NULL,
  "displayName" text NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "matchedUserId" text,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "user_contacts_owner_idx" ON "user_contacts" ("ownerId");

CREATE TABLE IF NOT EXISTS "call_logs" (
  "id" text PRIMARY KEY NOT NULL,
  "callerId" text NOT NULL,
  "calleeId" text NOT NULL,
  "conversationId" text,
  "callType" text DEFAULT 'voice' NOT NULL,
  "status" text DEFAULT 'started' NOT NULL,
  "durationSeconds" integer DEFAULT 0 NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "call_logs_caller_idx" ON "call_logs" ("callerId", "createdAt");

CREATE TABLE IF NOT EXISTS "muted_threads" (
  "id" text PRIMARY KEY NOT NULL,
  "userId" text NOT NULL,
  "threadType" text NOT NULL,
  "threadId" text NOT NULL,
  "mutedUntil" timestamp,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "muted_threads_unique" UNIQUE("userId", "threadType", "threadId")
);
CREATE INDEX IF NOT EXISTS "muted_threads_user_idx" ON "muted_threads" ("userId");

CREATE TABLE IF NOT EXISTS "user_settings" (
  "userId" text PRIMARY KEY NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "about" text DEFAULT 'Halo! Saya menggunakan CuitCuit.' NOT NULL,
  "lastSeenPrivacy" text DEFAULT 'everyone' NOT NULL,
  "photoPrivacy" text DEFAULT 'everyone' NOT NULL,
  "readReceipts" boolean DEFAULT true NOT NULL,
  "notifyMessages" boolean DEFAULT true NOT NULL,
  "notifyGroups" boolean DEFAULT true NOT NULL,
  "notifyCalls" boolean DEFAULT true NOT NULL,
  "globalSilent" boolean DEFAULT false NOT NULL,
  "enterToSend" boolean DEFAULT true NOT NULL,
  "fontSize" text DEFAULT 'normal' NOT NULL,
  "updatedAt" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "updatedAt" timestamp DEFAULT now() NOT NULL
);

INSERT INTO "app_settings" ("key", "value") VALUES
  ('daily_login_commission', '500'),
  ('active_group_commission', '1000'),
  ('active_page_commission', '1500')
ON CONFLICT ("key") DO NOTHING;

CREATE TABLE IF NOT EXISTS "wallets" (
  "userId" text PRIMARY KEY NOT NULL,
  "balance" integer DEFAULT 0 NOT NULL,
  "lastLoginClaimDate" text DEFAULT '' NOT NULL,
  "updatedAt" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "wallet_transactions" (
  "id" text PRIMARY KEY NOT NULL,
  "userId" text NOT NULL,
  "type" text NOT NULL,
  "amount" integer NOT NULL,
  "status" text DEFAULT 'completed' NOT NULL,
  "referenceId" text,
  "method" text DEFAULT '' NOT NULL,
  "destination" text DEFAULT '' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "wallet_tx_user_idx" ON "wallet_transactions" ("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "wallet_tx_status_idx" ON "wallet_transactions" ("status", "createdAt");

CREATE TABLE IF NOT EXISTS "commission_claims" (
  "id" text PRIMARY KEY NOT NULL,
  "userId" text NOT NULL,
  "targetType" text NOT NULL,
  "targetId" text NOT NULL,
  "claimDate" text NOT NULL,
  "amount" integer NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "commission_claims_unique" UNIQUE("userId", "targetType", "targetId", "claimDate")
);

CREATE TABLE IF NOT EXISTS "text_ads" (
  "id" text PRIMARY KEY NOT NULL,
  "ownerId" text NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "targetUrl" text DEFAULT '' NOT NULL,
  "placement" text DEFAULT 'all' NOT NULL,
  "cost" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "text_ads_placement_idx" ON "text_ads" ("placement", "status");

ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "avatarUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "bannerUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "category" text DEFAULT 'Umum' NOT NULL;
ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "privacy" text DEFAULT 'public' NOT NULL;

ALTER TABLE "chat_group_members" ADD COLUMN IF NOT EXISTS "isMuted" boolean DEFAULT false NOT NULL;
ALTER TABLE "group_messages" ADD COLUMN IF NOT EXISTS "replyToId" text;

ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "avatarUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "bannerUrl" text DEFAULT '' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "category" text DEFAULT 'Komunitas' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "privacy" text DEFAULT 'public' NOT NULL;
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
  ('page_rate_per_1k_views', '5000'),
  ('ad_cost', '10000')
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "cost" integer DEFAULT 0 NOT NULL;
ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "durationDays" integer DEFAULT 1 NOT NULL;
ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "targetImpressions" integer DEFAULT 1000 NOT NULL;
ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "impressions" integer DEFAULT 0 NOT NULL;
ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "editCount" integer DEFAULT 0 NOT NULL;
ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "approvedAt" timestamp;
ALTER TABLE "text_ads" ADD COLUMN IF NOT EXISTS "expiresAt" timestamp;
ALTER TABLE "text_ads" ALTER COLUMN "status" SET DEFAULT 'pending';

INSERT INTO "app_settings" ("key", "value") VALUES
  ('ad_target_impressions_per_day', '1000')
ON CONFLICT ("key") DO NOTHING;


ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "shareToken" text DEFAULT '' NOT NULL;
ALTER TABLE "community_pages" ADD COLUMN IF NOT EXISTS "shareToken" text DEFAULT '' NOT NULL;

CREATE TABLE IF NOT EXISTS "entity_invitations" (
  "id" text PRIMARY KEY NOT NULL,
  "targetType" text NOT NULL,
  "targetId" text NOT NULL,
  "inviterId" text NOT NULL,
  "inviteeId" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  "updatedAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "entity_invitations_unique" UNIQUE("targetType", "targetId", "inviteeId")
);
CREATE INDEX IF NOT EXISTS "entity_invitations_invitee_idx" ON "entity_invitations" ("inviteeId", "status");
ALTER TABLE "bank_accounts" ADD COLUMN IF NOT EXISTS "isActive" boolean DEFAULT true NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "bank_accounts_number_unique_idx" ON "bank_accounts" ("accountNumber");

CREATE TABLE IF NOT EXISTS "pinned_items" (
  "targetType" text NOT NULL,
  "targetId" text NOT NULL,
  "itemId" text NOT NULL,
  "pinnedBy" text NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "pinned_items_pk" PRIMARY KEY("targetType", "targetId")
);

ALTER TABLE "wallets" ADD COLUMN IF NOT EXISTS "coinBalance" integer DEFAULT 0 NOT NULL;

CREATE TABLE IF NOT EXISTS "coin_packages" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "coins" integer NOT NULL,
  "priceIdr" integer NOT NULL,
  "discountPercent" integer DEFAULT 0 NOT NULL,
  "isActive" boolean DEFAULT true NOT NULL,
  "sortOrder" integer DEFAULT 0 NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  "updatedAt" timestamp DEFAULT now() NOT NULL
);

INSERT INTO "coin_packages" ("id", "name", "coins", "priceIdr", "discountPercent", "isActive", "sortOrder") VALUES
  ('coin_pkg_mini', 'Paket Mini', 500, 5000, 0, true, 1),
  ('coin_pkg_populer', 'Paket Populer', 1000, 10000, 5, true, 2),
  ('coin_pkg_hemat', 'Paket Hemat', 5000, 50000, 10, true, 3),
  ('coin_pkg_sultan', 'Paket Sultan', 10000, 100000, 15, true, 4)
ON CONFLICT ("id") DO NOTHING;

CREATE TABLE IF NOT EXISTS "coin_transactions" (
  "id" text PRIMARY KEY NOT NULL,
  "userId" text NOT NULL,
  "type" text NOT NULL,
  "packageId" text,
  "packageName" text DEFAULT '' NOT NULL,
  "coins" integer NOT NULL,
  "amountIdr" integer NOT NULL,
  "discountPercent" integer DEFAULT 0 NOT NULL,
  "method" text DEFAULT '' NOT NULL,
  "destination" text DEFAULT '' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  "processedAt" timestamp
);
CREATE INDEX IF NOT EXISTS "coin_tx_user_idx" ON "coin_transactions" ("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "coin_tx_status_idx" ON "coin_transactions" ("status", "createdAt");

CREATE TABLE IF NOT EXISTS "video_ads" (
  "id" text PRIMARY KEY NOT NULL,
  "ownerId" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "videoUrl" text NOT NULL,
  "targetUrl" text DEFAULT '' NOT NULL,
  "placement" text DEFAULT 'all' NOT NULL,
  "durationDays" integer DEFAULT 1 NOT NULL,
  "cost" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "impressions" integer DEFAULT 0 NOT NULL,
  "approvedAt" timestamp,
  "expiresAt" timestamp,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "video_ads_status_idx" ON "video_ads" ("status", "createdAt");
ALTER TABLE "video_ads" ADD COLUMN IF NOT EXISTS "approvedAt" timestamp;
ALTER TABLE "video_ads" ADD COLUMN IF NOT EXISTS "expiresAt" timestamp;

CREATE TABLE IF NOT EXISTS "conversation_clears" (
  "userId" text NOT NULL,
  "conversationId" text NOT NULL,
  "clearedAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "conversation_clears_pk" PRIMARY KEY("userId", "conversationId")
);

CREATE TABLE IF NOT EXISTS "group_clears" (
  "userId" text NOT NULL,
  "groupId" text NOT NULL,
  "clearedAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "group_clears_pk" PRIMARY KEY("userId", "groupId")
);

CREATE TABLE IF NOT EXISTS "blocked_users" (
  "blockerId" text NOT NULL,
  "blockedId" text NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "blocked_users_pk" PRIMARY KEY("blockerId", "blockedId")
);

ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "username" text DEFAULT '' NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "user_settings_username_unique_idx"
  ON "user_settings" (lower("username"))
  WHERE "username" <> '';

ALTER TABLE "chat_groups" ADD COLUMN IF NOT EXISTS "slug" text DEFAULT '' NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "chat_groups_slug_unique_idx"
  ON "chat_groups" (lower("slug"))
  WHERE "slug" <> '';

ALTER TABLE "user_settings" ALTER COLUMN "about" SET DEFAULT 'Halo! Saya menggunakan CuitCuit.';
UPDATE "user_settings"
  SET "about" = regexp_replace("about", 'halochat', 'CuitCuit', 'gi')
  WHERE "about" ILIKE '%halochat%';
`

export function ensureFeatureTables(): Promise<void> {
  if (!initPromise) {
    initPromise = pool
      .query(SCHEMA_SQL)
      .then(() => undefined)
      .catch((err) => {
        initPromise = null
        throw err
      })
  }
  return initPromise
}
