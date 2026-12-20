'use server'

import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { attachments, communityPages, pageFollows, posts, users } from '@/lib/db/schema'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { headers } from 'next/headers'

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user
}

export type CommunityPageSummary = {
  id: string
  ownerId: string
  name: string
  slug: string
  description: string
  followerCount: number
  isFollowing: boolean
}

export type FeedPost = {
  id: string
  authorId: string
  authorName: string
  pageId: string | null
  pageName: string | null
  pageSlug: string | null
  body: string
  createdAt: Date
  attachment: { id: string; filename: string; contentType: string; byteSize: number } | null
}

export async function getCommunityData() {
  const user = await requireUser()
  const pages = await db.select().from(communityPages).orderBy(desc(communityPages.createdAt)).limit(100)
  const [followRows, followerRows] = pages.length
    ? await Promise.all([
        db.select({ pageId: pageFollows.pageId }).from(pageFollows).where(and(
          eq(pageFollows.userId, user.id),
          inArray(pageFollows.pageId, pages.map((page) => page.id)),
        )),
        db.select({ pageId: pageFollows.pageId }).from(pageFollows).where(inArray(pageFollows.pageId, pages.map((page) => page.id))),
      ])
    : [[], []]
  const followed = new Set(followRows.map((row) => row.pageId))
  const followerCounts = new Map<string, number>()
  for (const row of followerRows) followerCounts.set(row.pageId, (followerCounts.get(row.pageId) ?? 0) + 1)

  const postRows = await db.select({
    id: posts.id,
    authorId: posts.authorId,
    authorName: users.name,
    pageId: posts.pageId,
    pageName: communityPages.name,
    pageSlug: communityPages.slug,
    body: posts.body,
    createdAt: posts.createdAt,
    attachmentId: attachments.id,
    attachmentName: attachments.filename,
    attachmentType: attachments.contentType,
    attachmentSize: attachments.byteSize,
  })
    .from(posts)
    .innerJoin(users, eq(posts.authorId, users.id))
    .leftJoin(communityPages, eq(posts.pageId, communityPages.id))
    .leftJoin(attachments, eq(posts.attachmentId, attachments.id))
    .orderBy(desc(posts.createdAt))
    .limit(100)

  const communityPagesResult: CommunityPageSummary[] = pages.map((page) => ({
    id: page.id,
    ownerId: page.ownerId,
    name: page.name,
    slug: page.slug,
    description: page.description,
    followerCount: followerCounts.get(page.id) ?? 0,
    isFollowing: followed.has(page.id),
  }))
  const feed: FeedPost[] = postRows.map((post) => ({
    id: post.id,
    authorId: post.authorId,
    authorName: post.authorName,
    pageId: post.pageId,
    pageName: post.pageName,
    pageSlug: post.pageSlug,
    body: post.body,
    createdAt: post.createdAt,
    attachment: post.attachmentId && post.attachmentName && post.attachmentType
      ? { id: post.attachmentId, filename: post.attachmentName, contentType: post.attachmentType, byteSize: post.attachmentSize ?? 0 }
      : null,
  }))
  return { pages: communityPagesResult, feed }
}

export async function createCommunityPage(name: string, description: string) {
  const user = await requireUser()
  const cleanName = typeof name === 'string' ? name.trim() : ''
  const cleanDescription = typeof description === 'string' ? description.trim() : ''
  if (cleanName.length < 2 || cleanName.length > 60) throw new Error('Page name must be 2–60 characters')
  if (cleanDescription.length > 240) throw new Error('Description is too long')
  const slug = `${cleanName.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'community'}-${crypto.randomUUID().slice(0, 6)}`
  const [page] = await db.insert(communityPages).values({
    id: crypto.randomUUID(),
    ownerId: user.id,
    name: cleanName,
    slug,
    description: cleanDescription,
  }).returning({ id: communityPages.id, slug: communityPages.slug })
  return page
}

export async function followCommunityPage(pageId: string, follow: boolean) {
  const user = await requireUser()
  if (typeof pageId !== 'string' || pageId.length > 100 || typeof follow !== 'boolean') throw new Error('Invalid page')
  const [page] = await db.select({ id: communityPages.id }).from(communityPages).where(eq(communityPages.id, pageId)).limit(1)
  if (!page) throw new Error('Page not found')
  if (follow) {
    await db.insert(pageFollows).values({ id: crypto.randomUUID(), pageId, userId: user.id }).onConflictDoNothing()
  } else {
    await db.delete(pageFollows).where(and(eq(pageFollows.pageId, pageId), eq(pageFollows.userId, user.id)))
  }
}

export async function createPost(body: string, pageId: string | null, attachmentId: string | null) {
  const user = await requireUser()
  const cleanBody = typeof body === 'string' ? body.trim() : ''
  if (cleanBody.length > 2000 || (!cleanBody && !attachmentId)) throw new Error('Post must include text or an attachment')
  if (pageId !== null) {
    if (typeof pageId !== 'string' || pageId.length > 100) throw new Error('Invalid page')
    const [page] = await db.select({ ownerId: communityPages.ownerId }).from(communityPages).where(eq(communityPages.id, pageId)).limit(1)
    if (!page || page.ownerId !== user.id) throw new Error('Only page owners can post as a community page')
  }
  let fileId: string | null = null
  if (attachmentId) {
    if (typeof attachmentId !== 'string' || attachmentId.length > 100) throw new Error('Invalid attachment')
    const [file] = await db.select({ id: attachments.id }).from(attachments).where(and(
      eq(attachments.id, attachmentId), eq(attachments.ownerId, user.id),
    )).limit(1)
    if (!file) throw new Error('Attachment not found')
    fileId = file.id
  }
  const [post] = await db.insert(posts).values({
    id: crypto.randomUUID(),
    authorId: user.id,
    pageId,
    body: cleanBody || 'Membagikan lampiran',
    attachmentId: fileId,
  }).returning({ id: posts.id })
  return post
}
