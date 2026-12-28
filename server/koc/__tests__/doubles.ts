// Test doubles for the KOC module: product source, social sink, admin hooks and storage cleanup.
import { randomUUID } from 'node:crypto'
import type { AdminAuditEntry } from '../../admin/types.js'
import type { PublicUser } from '../../auth/auth-store.js'
import type { ShopProduct, ShopProductStatus } from '../../shop/types.js'
import type { CreatorPostPublication, SocialRelations } from '../../social/social-service.js'
import type { ReviewNotificationKind, SocialPerson } from '../../social/types.js'
import type { StorageCleanup } from '../../storage/storage-cleanup.js'
import type { KocAdminHooks, KocProductSource, KocSocialSink } from '../koc-service.js'

export const makeUser = (id: string, role: PublicUser['role']): PublicUser => ({
  id, email: `${id}@example.com`, displayName: id, createdAt: '2026-01-01T00:00:00.000Z', role, status: 'active',
})

export class FakeProducts implements KocProductSource {
  readonly products = new Map<string, ShopProduct>()
  readonly roles: Record<string, string> = {}

  add(ownerId: string, status: ShopProductStatus, title = 'Áo sơ mi'): ShopProduct {
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, this.products.size)).toISOString()
    const product: ShopProduct = {
      id: randomUUID(), ownerId, platform: 'shopee', title, priceVnd: 199000, imageUrl: 'https://down-vn.img.susercontent.com/file/a',
      affiliateUrl: `https://s.shopee.vn/${randomUUID().slice(0, 8)}`, subId: null, status, reviewNote: null, reviewedBy: null,
      reviewedAt: null, createdAt: now, updatedAt: now,
    }
    this.products.set(product.id, product)
    return { ...product }
  }

  findById(id: string): ShopProduct | null {
    const product = this.products.get(id)
    return product ? { ...product } : null
  }

  findManyByIds(ids: string[]): ShopProduct[] {
    return ids.flatMap(id => this.products.has(id) ? [{ ...this.products.get(id)! }] : [])
  }

  listTaggable(ownerId: string, limit: number): ShopProduct[] {
    return [...this.products.values()]
      .filter(item => (item.ownerId === ownerId && (item.status === 'active' || item.status === 'pending'))
        || (this.roles[item.ownerId] === 'admin' && item.status === 'active'))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
  }

  listByStatus(status: ShopProductStatus, limit: number): ShopProduct[] {
    return [...this.products.values()].filter(item => item.status === status)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, limit)
  }

  review(id: string, decision: 'active' | 'rejected', reviewerId: string, note: string | null, expected?: { title: string; imageUrl: string | null }): ShopProduct | null {
    const product = this.products.get(id)
    // Giống câu UPDATE thật: chỉ ghi khi còn 'pending' và (nếu có) đúng bản người duyệt đã xem.
    if (!product || product.status !== 'pending') return null
    if (expected && (product.title !== expected.title || product.imageUrl !== expected.imageUrl)) return null
    Object.assign(product, { status: decision, reviewNote: note, reviewedBy: reviewerId, reviewedAt: new Date().toISOString() })
    return { ...product }
  }

  ownerRoles(ownerIds: string[]): Record<string, string> {
    return Object.fromEntries(ownerIds.map(id => [id, this.roles[id] ?? 'koc']))
  }
}

export class FakeSocial implements KocSocialSink {
  readonly published = new Map<string, CreatorPostPublication>()
  readonly notifications: Array<{ userId: string; actorId: string; kind: ReviewNotificationKind; targetId: string }> = []
  /** [follower, creator] pairs. */
  readonly follows: Array<[string, string]> = []
  /** [blocker, blocked] pairs. */
  readonly blocks: Array<[string, string]> = []
  /** Public profiles returned by publicPeople; ids not here fall back to KocRepository.ownerInfo. */
  readonly people: Record<string, SocialPerson> = {}
  failPublish = false
  failRemove = false
  /** When set, acts like the SQLite social store: only ids in `onFeed` count as still visible on social. */
  onFeed: Set<string> | null = null

  publishCreatorPost(post: CreatorPostPublication): void {
    if (this.failPublish) throw new Error('publish failed')
    this.published.set(post.id, post)
  }

  removeCreatorPost(postId: string): void {
    if (this.failRemove) throw new Error('remove failed')
    this.published.delete(postId)
  }

  relations(viewerId: string): SocialRelations {
    return {
      followingIds: this.follows.filter(([follower]) => follower === viewerId).map(([, creator]) => creator),
      blockedIds: [...new Set(this.blocks.flatMap(([blocker, blocked]) =>
        blocker === viewerId ? [blocked] : blocked === viewerId ? [blocker] : []))],
    }
  }

  publicPeople(userIds: string[]): Record<string, SocialPerson> {
    return Object.fromEntries(userIds.flatMap(id => this.people[id] ? [[id, { ...this.people[id]! }]] : []))
  }

  get visibleCreatorPostIds(): ((postIds: string[]) => string[]) | undefined {
    const onFeed = this.onFeed
    return onFeed ? (postIds: string[]) => postIds.filter(id => onFeed.has(id)) : undefined
  }

  notify(userId: string, actorId: string, kind: ReviewNotificationKind, targetId: string): void {
    this.notifications.push({ userId, actorId, kind, targetId })
  }
}

export class FakeAdmin implements KocAdminHooks {
  readonly trusted = new Set<string>()
  readonly audit: Array<{ actorId: string; action: AdminAuditEntry['action']; targetId: string; details: Record<string, string> }> = []

  async recordAudit(actor: PublicUser, action: AdminAuditEntry['action'], targetId: string, details: Record<string, string>): Promise<void> {
    this.audit.push({ actorId: actor.id, action, targetId, details })
  }

  async isKocTrusted(userId: string): Promise<boolean> {
    return this.trusted.has(userId)
  }
}

export class FakeCleanup implements StorageCleanup {
  readonly discarded: Array<{ keys: string[]; reason: string }> = []
  async enqueue(keys: Iterable<string>, reason: string): Promise<void> {
    this.discarded.push({ keys: [...keys], reason })
  }
}
