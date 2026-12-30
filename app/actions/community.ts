'use server'

import { auth } from '@/lib/auth'
import { db, pool } from '@/lib/db'
import { getActivePromotedEntityIds } from '@/app/actions/promotions'
import { ensureFeatureTables } from '@/lib/db/ensure-tables'
import { loadPostInteractions, type PostReactionSummary } from '@/app/actions/post-interactions'
import { getFollowedUserIds } from '@/app/actions/follows'
import { attachments, communityPages, entityInvitations, pageFollows, posts, users } from '@/lib/db/schema'
import { and, desc, eq, gt, ilike, inArray } from 'drizzle-orm'
import { headers } from 'next/headers'

async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error('Unauthorized')
  return session.user
}

function isAdminEmail(email?: string | null): boolean {
  if (!email) return false
  const list = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.trim().toLowerCase())
}

async function getModeratedPageIds(userId: string): Promise<Set<string>> {
  try {
    const res = await pool.query<{ pageId: string }>(
      `SELECT "pageId" FROM "page_moderators" WHERE "userId" = $1`,
      [userId],
    )
    return new Set(res.rows.map((r) => r.pageId))
  } catch {
    return new Set()
  }
}

export type CommunityPageSummary = {
  id: string
  ownerId: string
  name: string
  slug: string
  description: string
  avatarUrl: string
  bannerUrl: string
  privacy: string
  followerCount: number
  isFollowing: boolean
}

export type FeedPost = {
  id: string
  authorId: string
  authorName: string
  authorImage: string | null
  pageId: string | null
  pageName: string | null
  pageSlug: string | null
  pageAvatarUrl: string | null
  body: string
  createdAt: Date
  attachment: { id: string; filename: string; contentType: string; byteSize: number } | null
  likeCount?: number
  likedByMe?: boolean
  shareCount?: number
  commentCount?: number
  viewCount?: number
  reactions?: PostReactionSummary[]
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
    authorImage: users.image,
    pageId: posts.pageId,
    pageName: communityPages.name,
    pageSlug: communityPages.slug,
    pageAvatarUrl: communityPages.avatarUrl,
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
    .where(gt(posts.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)))
    .orderBy(desc(posts.createdAt))
    .limit(100)

  const isAppAdmin = isAdminEmail(user.email)
  const [moderatedPageIds, activePromoPageIds] = await Promise.all([
    getModeratedPageIds(user.id),
    getActivePromotedEntityIds('page'),
  ])

  // Pages visible in the sidebar directory:
  // ONLY app admin, page owner/moderator, followers, or actively promoted pages.
  const visiblePageIds = new Set(
    pages
      .filter(
        (p) =>
          isAppAdmin ||
          p.ownerId === user.id ||
          moderatedPageIds.has(p.id) ||
          followed.has(p.id) ||
          activePromoPageIds.has(p.id),
      )
      .map((p) => p.id),
  )
  // Page POSTS are strictly visible ONLY to followers (and page owner/moderator/app admin)
  const followedOrOwnedPageIds = new Set(
    pages
      .filter((p) => isAppAdmin || p.ownerId === user.id || moderatedPageIds.has(p.id) || followed.has(p.id))
      .map((p) => p.id),
  )
  // Personal STATUS posts are visible ONLY to friends & contacts who saved our number (plus self)
  const followedIds = await getFollowedUserIds(user.id)
  const friendAndContactIds = new Set<string>([user.id, ...followedIds])

  const communityPagesResult: CommunityPageSummary[] = pages
    .filter((p) => visiblePageIds.has(p.id))
    .map((page) => ({
      id: page.id,
      ownerId: page.ownerId,
      name: page.name,
      slug: page.slug,
      description: page.description,
      avatarUrl: page.avatarUrl,
      bannerUrl: page.bannerUrl,
      privacy: page.privacy,
      followerCount: followerCounts.get(page.id) ?? 0,
      isFollowing: followed.has(page.id),
    }))

  const filteredPosts = postRows.filter((post) => {
    if (post.pageId) return followedOrOwnedPageIds.has(post.pageId)
    return friendAndContactIds.has(post.authorId)
  })

  const interactionsMap = await loadPostInteractions(
    filteredPosts.map((p) => p.id),
    user.id,
  )

  const feed: FeedPost[] = filteredPosts.map((post) => {
    const inter = interactionsMap[post.id] ?? {
      likeCount: 0,
      likedByMe: false,
      shareCount: 0,
      commentCount: 0,
      viewCount: 0,
      reactions: [],
    }
    return {
      id: post.id,
      authorId: post.authorId,
      authorName: post.authorName,
      authorImage: post.authorImage ?? null,
      pageId: post.pageId,
      pageName: post.pageName,
      pageSlug: post.pageSlug,
      pageAvatarUrl: post.pageAvatarUrl ?? null,
      body: post.body,
      createdAt: post.createdAt,
      attachment: post.attachmentId && post.attachmentName && post.attachmentType
        ? { id: post.attachmentId, filename: post.attachmentName, contentType: post.attachmentType, byteSize: post.attachmentSize ?? 0 }
        : null,
      likeCount: inter.likeCount,
      likedByMe: inter.likedByMe,
      shareCount: inter.shareCount,
      commentCount: inter.commentCount,
      viewCount: inter.viewCount,
      reactions: inter.reactions,
    }
  })
  return { pages: [] as CommunityPageSummary[], feed: feed.filter((p) => !p.pageId) }
}

export async function createCommunityPage(name: string, description: string, privacy: 'public' | 'private' = 'public') {
  const user = await requireUser()
  const cleanName = typeof name === 'string' ? name.trim() : ''
  const cleanDescription = typeof description === 'string' ? description.trim() : ''
  if (cleanName.length < 2 || cleanName.length > 60) throw new Error('Page name must be 2–60 characters')
  if (cleanDescription.length > 240) throw new Error('Description is too long')
  const slug = `${cleanName.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'community'}-${crypto.randomUUID().slice(0, 6)}`
  await ensureFeatureTables()
  const [page] = await db.insert(communityPages).values({
    id: crypto.randomUUID(),
    ownerId: user.id,
    name: cleanName,
    slug,
    description: cleanDescription,
    privacy: privacy === 'private' ? 'private' : 'public',
    shareToken: crypto.randomUUID().replace(/-/g, ''),
  }).returning({ id: communityPages.id, slug: communityPages.slug })
  return page
}

export async function followCommunityPage(pageId: string, follow: boolean) {
  const user = await requireUser()
  await ensureFeatureTables()
  if (typeof pageId !== 'string' || pageId.length > 100 || typeof follow !== 'boolean') throw new Error('Invalid page')
  const [page] = await db.select({ id: communityPages.id, ownerId: communityPages.ownerId, privacy: communityPages.privacy }).from(communityPages).where(eq(communityPages.id, pageId)).limit(1)
  if (!page) throw new Error('Page not found')
  if (follow) {
    if (page.ownerId !== user.id && page.privacy === 'private') {
      const [acceptedInvite] = await db
        .select({ id: entityInvitations.id })
        .from(entityInvitations)
        .where(and(
          eq(entityInvitations.targetType, 'page'),
          eq(entityInvitations.targetId, pageId),
          eq(entityInvitations.inviteeId, user.id),
          eq(entityInvitations.status, 'accepted'),
        ))
        .limit(1)
      if (!acceptedInvite) {
        throw new Error('Hanya pengguna yang menerima undangan yang dapat mengikuti halaman ini.')
      }
    }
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

export type PageSearchResult = {
  id: string
  ownerId: string
  name: string
  slug: string
  description: string
  avatarUrl: string
  privacy: string
  followerCount: number
  isFollowing: boolean
  pendingInvitationId: string | null
}

export async function searchPagesByName(query: string): Promise<PageSearchResult[]> {
  const user = await requireUser()
  await ensureFeatureTables()
  const raw = typeof query === 'string' ? query.trim().slice(0, 80) : ''
  if (raw.length < 2) return []

  const found = await db
    .select()
    .from(communityPages)
    .where(ilike(communityPages.name, `%${raw}%`))
    .orderBy(desc(communityPages.createdAt))
    .limit(20)
  if (found.length === 0) return []

  const pageIds = found.map((p) => p.id)
  const [follows, invites] = await Promise.all([
    db.select({ pageId: pageFollows.pageId, userId: pageFollows.userId })
      .from(pageFollows)
      .where(inArray(pageFollows.pageId, pageIds)),
    db.select({ id: entityInvitations.id, targetId: entityInvitations.targetId })
      .from(entityInvitations)
      .where(and(
        eq(entityInvitations.targetType, 'page'),
        eq(entityInvitations.inviteeId, user.id),
        eq(entityInvitations.status, 'pending'),
        inArray(entityInvitations.targetId, pageIds),
      )),
  ])

  const countMap = new Map<string, number>()
  const followSet = new Set<string>()
  for (const f of follows) {
    countMap.set(f.pageId, (countMap.get(f.pageId) ?? 0) + 1)
    if (f.userId === user.id) followSet.add(f.pageId)
  }
  const inviteMap = new Map(invites.map((i) => [i.targetId, i.id]))

  const isAppAdmin = isAdminEmail(user.email)
  const [moderatedPageIds, activePromoPageIds] = await Promise.all([
    getModeratedPageIds(user.id),
    getActivePromotedEntityIds('page'),
  ])

  return found
    .filter(
      (p) =>
        isAppAdmin ||
        p.ownerId === user.id ||
        moderatedPageIds.has(p.id) ||
        followSet.has(p.id) ||
        inviteMap.has(p.id) ||
        activePromoPageIds.has(p.id),
    )
    .map((p) => ({
      id: p.id,
      ownerId: p.ownerId,
      name: p.name,
      slug: p.slug,
      description: p.description,
      avatarUrl: p.avatarUrl,
      privacy: p.privacy,
      followerCount: countMap.get(p.id) ?? 0,
      isFollowing: followSet.has(p.id),
      pendingInvitationId: inviteMap.get(p.id) ?? null,
    }))
}

export async function getPageByShareToken(token: string) {
  const user = await requireUser()
  await ensureFeatureTables()
  const clean = typeof token === 'string' ? token.trim() : ''
  if (!clean) return null

  const [page] = await db.select().from(communityPages).where(eq(communityPages.shareToken, clean)).limit(1)
  if (!page) return null

  const [follows, [invite], postRows] = await Promise.all([
    db.select({ userId: pageFollows.userId }).from(pageFollows).where(eq(pageFollows.pageId, page.id)),
    db.select({ id: entityInvitations.id }).from(entityInvitations).where(and(
      eq(entityInvitations.targetType, 'page'),
      eq(entityInvitations.targetId, page.id),
      eq(entityInvitations.inviteeId, user.id),
      eq(entityInvitations.status, 'pending'),
    )).limit(1),
    db.select({
      id: posts.id,
      authorId: posts.authorId,
      authorName: users.name,
      authorImage: users.image,
      pageId: posts.pageId,
      pageName: communityPages.name,
      pageSlug: communityPages.slug,
      pageAvatarUrl: communityPages.avatarUrl,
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
      .where(and(eq(posts.pageId, page.id), gt(posts.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))))
      .orderBy(desc(posts.createdAt))
      .limit(50),
  ])

  return {
    page: {
      id: page.id,
      ownerId: page.ownerId,
      name: page.name,
      slug: page.slug,
      description: page.description,
      followerCount: follows.length,
      isFollowing: follows.some((f) => f.userId === user.id),
      pendingInvitationId: invite?.id ?? null,
    },
    posts: postRows.map((post) => ({
      id: post.id,
      authorId: post.authorId,
      authorName: post.authorName,
      authorImage: post.authorImage ?? null,
      pageId: post.pageId,
      pageName: post.pageName,
      pageSlug: post.pageSlug,
      pageAvatarUrl: post.pageAvatarUrl ?? null,
      body: post.body,
      createdAt: post.createdAt,
      attachment: post.attachmentId && post.attachmentName && post.attachmentType
        ? { id: post.attachmentId, filename: post.attachmentName, contentType: post.attachmentType, byteSize: post.attachmentSize ?? 0 }
        : null,
    })),
  }
}

export async function editCommunityPost(postId: string, newBody: string): Promise<void> {
  const currentUser = await requireUser()
  const cleanBody = typeof newBody === 'string' ? newBody.trim() : ''
  if (!cleanBody || cleanBody.length > 2000) throw new Error('Isi postingan harus 1–2000 karakter.')
  const [existing] = await db.select({ id: posts.id, authorId: posts.authorId }).from(posts).where(eq(posts.id, postId)).limit(1)
  if (!existing) throw new Error('Postingan tidak ditemukan.')
  if (existing.authorId !== currentUser.id) throw new Error('Hanya penulis yang dapat mengedit postingan ini.')
  await db.update(posts).set({ body: cleanBody }).where(eq(posts.id, postId))
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  const currentUser = await requireUser()
  const [existing] = await db.select({ id: posts.id, authorId: posts.authorId, pageId: posts.pageId }).from(posts).where(eq(posts.id, postId)).limit(1)
  if (!existing) throw new Error('Postingan tidak ditemukan.')
  let allowed = existing.authorId === currentUser.id
  if (!allowed && existing.pageId) {
    const [page] = await db.select({ ownerId: communityPages.ownerId }).from(communityPages).where(eq(communityPages.id, existing.pageId)).limit(1)
    if (page?.ownerId === currentUser.id) allowed = true
  }
  if (!allowed) throw new Error('Anda tidak memiliki izin menghapus postingan ini.')
  await db.delete(posts).where(eq(posts.id, postId))
}
