import {
  boolean,
  check,
  index,
  uniqueIndex,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

export const users = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const sessions = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
})

export const accounts = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestamp('accessTokenExpiresAt'),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const verifications = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').defaultNow(),
  updatedAt: timestamp('updatedAt').defaultNow(),
})

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    participantOneId: text('participantOneId').notNull(),
    participantTwoId: text('participantTwoId').notNull(),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
    updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  },
  (table) => [
    check('conversations_distinct_participants', sql`${table.participantOneId} <> ${table.participantTwoId}`),
    unique('conversations_unique_pair').on(table.participantOneId, table.participantTwoId),
    index('conversations_participants_idx').on(table.participantOneId, table.participantTwoId),
  ],
)

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversationId').notNull(),
    senderId: text('senderId').notNull(),
    body: text('body').notNull(),
    attachmentId: text('attachmentId'),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
    readAt: timestamp('readAt'),
  },
  (table) => [index('messages_conversation_created_idx').on(table.conversationId, table.createdAt)],
)

export const attachments = pgTable('attachments', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull(),
  pathname: text('pathname').notNull().unique(),
  filename: text('filename').notNull(),
  contentType: text('contentType').notNull(),
  byteSize: integer('byteSize').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [index('attachments_owner_idx').on(table.ownerId, table.createdAt)])

export const chatGroups = pgTable('chat_groups', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().default(''),
  description: text('description').notNull().default(''),
  ownerId: text('ownerId').notNull(),
  avatarUrl: text('avatarUrl').notNull().default(''),
  bannerUrl: text('bannerUrl').notNull().default(''),
  category: text('category').notNull().default('Umum'),
  privacy: text('privacy').notNull().default('public'),
  shareToken: text('shareToken').notNull().default(''),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const chatGroupMembers = pgTable('chat_group_members', {
  id: text('id').primaryKey(),
  groupId: text('groupId').notNull(),
  userId: text('userId').notNull(),
  role: text('role').notNull().default('member'),
  isMuted: boolean('isMuted').notNull().default(false),
  joinedAt: timestamp('joinedAt').notNull().defaultNow(),
}, (table) => [
  unique('chat_group_members_pair_unique').on(table.groupId, table.userId),
  index('chat_group_members_user_idx').on(table.userId, table.groupId),
])

export const groupMessages = pgTable('group_messages', {
  id: text('id').primaryKey(),
  groupId: text('groupId').notNull(),
  senderId: text('senderId').notNull(),
  body: text('body').notNull(),
  attachmentId: text('attachmentId'),
  replyToId: text('replyToId'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  readAt: timestamp('readAt'),
}, (table) => [index('group_messages_timeline_idx').on(table.groupId, table.createdAt)])

export const communityPages = pgTable('community_pages', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  avatarUrl: text('avatarUrl').notNull().default(''),
  bannerUrl: text('bannerUrl').notNull().default(''),
  category: text('category').notNull().default('Komunitas'),
  privacy: text('privacy').notNull().default('public'),
  viewCount: integer('viewCount').notNull().default(0),
  shareToken: text('shareToken').notNull().default(''),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const pageFollows = pgTable('page_follows', {
  id: text('id').primaryKey(),
  pageId: text('pageId').notNull(),
  userId: text('userId').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  unique('page_follows_pair_unique').on(table.pageId, table.userId),
  index('page_follows_user_idx').on(table.userId, table.pageId),
])

export const posts = pgTable('posts', {
  id: text('id').primaryKey(),
  authorId: text('authorId').notNull(),
  pageId: text('pageId'),
  body: text('body').notNull(),
  attachmentId: text('attachmentId'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  index('posts_feed_created_idx').on(table.createdAt),
  index('posts_page_created_idx').on(table.pageId, table.createdAt),
])

/* ---------- Fitur Tambahan Cuit Cuit ---------- */

// 1. Sinkron kontak ponsel
export const userContacts = pgTable('user_contacts', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull(),
  displayName: text('displayName').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  matchedUserId: text('matchedUserId'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  index('user_contacts_owner_idx').on(table.ownerId),
])

// 2. Log panggilan suara & video
export const callLogs = pgTable('call_logs', {
  id: text('id').primaryKey(),
  callerId: text('callerId').notNull(),
  calleeId: text('calleeId').notNull(),
  conversationId: text('conversationId'),
  callType: text('callType').notNull().default('voice'), // 'voice' | 'video'
  status: text('status').notNull().default('started'), // 'started' | 'ended' | 'missed'
  durationSeconds: integer('durationSeconds').notNull().default(0),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  index('call_logs_caller_idx').on(table.callerId, table.createdAt),
])

// 3. Mode silent chat / grup
export const mutedThreads = pgTable('muted_threads', {
  id: text('id').primaryKey(),
  userId: text('userId').notNull(),
  threadType: text('threadType').notNull(), // 'conversation' | 'group'
  threadId: text('threadId').notNull(),
  mutedUntil: timestamp('mutedUntil'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  unique('muted_threads_unique').on(table.userId, table.threadType, table.threadId),
  index('muted_threads_user_idx').on(table.userId),
])

// 5. Pengaturan Aplikasi
export const userSettings = pgTable('user_settings', {
  userId: text('userId').primaryKey(),
  username: text('username').notNull().default(''),
  phone: text('phone').notNull().default(''),
  about: text('about').notNull().default('Halo! Saya menggunakan CuitCuit.'),
  lastSeenPrivacy: text('lastSeenPrivacy').notNull().default('everyone'), // 'everyone' | 'contacts' | 'nobody'
  photoPrivacy: text('photoPrivacy').notNull().default('everyone'),
  readReceipts: boolean('readReceipts').notNull().default(true),
  notifyMessages: boolean('notifyMessages').notNull().default(true),
  notifyGroups: boolean('notifyGroups').notNull().default(true),
  notifyCalls: boolean('notifyCalls').notNull().default(true),
  globalSilent: boolean('globalSilent').notNull().default(false),
  enterToSend: boolean('enterToSend').notNull().default(true),
  fontSize: text('fontSize').notNull().default('normal'), // 'small' | 'normal' | 'large'
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

// 6. Pengaturan sistem / komisi admin
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

// 6, 7, 8, 9. Dompet, komisi, deposit, penarikan, transfer/gift
export const wallets = pgTable('wallets', {
  userId: text('userId').primaryKey(),
  balance: integer('balance').notNull().default(0),
  coinBalance: integer('coinBalance').notNull().default(0),
  lastLoginClaimDate: text('lastLoginClaimDate').notNull().default(''), // YYYY-MM-DD
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const walletTransactions = pgTable('wallet_transactions', {
  id: text('id').primaryKey(),
  userId: text('userId').notNull(),
  type: text('type').notNull(), // 'daily_login' | 'group_commission' | 'page_commission' | 'deposit' | 'withdraw' | 'transfer_in' | 'transfer_out' | 'gift_in' | 'gift_out' | 'ad_payment' | 'ad_refund'
  amount: integer('amount').notNull(), // positive = credit, negative = debit
  status: text('status').notNull().default('completed'), // 'pending' | 'completed' | 'rejected'
  referenceId: text('referenceId'),
  method: text('method').notNull().default(''),
  destination: text('destination').notNull().default(''),
  note: text('note').notNull().default(''),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  index('wallet_tx_user_idx').on(table.userId, table.createdAt),
  index('wallet_tx_status_idx').on(table.status, table.createdAt),
])

export const commissionClaims = pgTable('commission_claims', {
  id: text('id').primaryKey(),
  userId: text('userId').notNull(),
  targetType: text('targetType').notNull(), // 'login' | 'group' | 'page'
  targetId: text('targetId').notNull(),
  claimDate: text('claimDate').notNull(), // YYYY-MM-DD
  amount: integer('amount').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  unique('commission_claims_unique').on(table.userId, table.targetType, table.targetId, table.claimDate),
])

// 10. Iklan teks di halaman pribadi, grup, atau fanspage
export const textAds = pgTable('text_ads', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  targetUrl: text('targetUrl').notNull().default(''),
  placement: text('placement').notNull().default('all'), // 'personal' | 'group' | 'fanspage' | 'all'
  cost: integer('cost').notNull().default(0),
  durationDays: integer('durationDays').notNull().default(1),
  targetImpressions: integer('targetImpressions').notNull().default(1000),
  impressions: integer('impressions').notNull().default(0),
  editCount: integer('editCount').notNull().default(0),
  approvedAt: timestamp('approvedAt'),
  expiresAt: timestamp('expiresAt'),
  status: text('status').notNull().default('pending'), // 'pending' | 'active' | 'paused' | 'rejected' | 'completed'
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  index('text_ads_placement_idx').on(table.placement, table.status),
])

// 5. Rekening bank terkunci (maksimal 5 per pengguna)
export const bankAccounts = pgTable('bank_accounts', {
  id: text('id').primaryKey(),
  userId: text('userId').notNull(),
  bankName: text('bankName').notNull(),
  accountNumber: text('accountNumber').notNull(),
  accountHolder: text('accountHolder').notNull(),
  isActive: boolean('isActive').notNull().default(true),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
}, (table) => [
  index('bank_accounts_user_idx').on(table.userId),
  uniqueIndex('bank_accounts_number_unique_idx').on(table.accountNumber),
])

// Undangan bergabung grup / mengikuti halaman (hanya penerima yang menyetujui yang bisa join)
export const entityInvitations = pgTable('entity_invitations', {
  id: text('id').primaryKey(),
  targetType: text('targetType').notNull(), // 'group' | 'page'
  targetId: text('targetId').notNull(),
  inviterId: text('inviterId').notNull(),
  inviteeId: text('inviteeId').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'declined'
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
}, (table) => [
  unique('entity_invitations_unique').on(table.targetType, table.targetId, table.inviteeId),
  index('entity_invitations_invitee_idx').on(table.inviteeId, table.status),
])
