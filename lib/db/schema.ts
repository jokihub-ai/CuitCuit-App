import {
  boolean,
  check,
  index,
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
  phoneNumber: text('phoneNumber'),
  phoneNumberVerified: boolean('phoneNumberVerified').notNull().default(false),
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
  description: text('description').notNull().default(''),
  ownerId: text('ownerId').notNull(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const chatGroupMembers = pgTable('chat_group_members', {
  id: text('id').primaryKey(),
  groupId: text('groupId').notNull(),
  userId: text('userId').notNull(),
  role: text('role').notNull().default('member'),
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
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  readAt: timestamp('readAt'),
}, (table) => [index('group_messages_timeline_idx').on(table.groupId, table.createdAt)])

export const communityPages = pgTable('community_pages', {
  id: text('id').primaryKey(),
  ownerId: text('ownerId').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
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
