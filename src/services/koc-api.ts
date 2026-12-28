import { shrinkPhoto } from '../lib/shrink-photo'
import type {
  KocFeedPage,
  KocFeedPost,
  KocItemProduct,
  KocPost,
  KocPostStats,
  KocPostInput,
  KocPublicPost,
  KocReportInput,
  KocReportResult,
  KocStats,
  KocStatsRange,
  WishlistItem,
} from '../../server/koc/types'
import { apiFetch } from './api-client'
import { t, tServer } from '../i18n'

/** Khớp với /api/koc ở máy chủ (server/koc). Chỉ tài khoản KOL/KOC gọi được. */
export type KocPostList = { items: KocPost[]; legacyCount?: number }

/** Lỗi từ máy chủ kèm mã HTTP (vd. 404 khi bài không còn hiện, 409 khi đã báo món). */
export class KocApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'KocApiError'
  }
}

const readJson = async <T>(response: Response, fallback: string): Promise<T> => {
  const body = await response.json().catch(() => null) as (T & { message?: string }) | null
  if (!response.ok) throw new KocApiError(tServer(body?.message) ?? fallback, response.status)
  return body as T
}

/** Bộ lọc bảng tin "Cảm hứng": tất cả, KOC đang theo dõi, hoặc bài đã lưu. */
export type InspirationScope = 'all' | 'following' | 'saved'
export type InspirationQuery = { cursor?: string | null; styleTags?: string[]; occasionTags?: string[]; scope?: InspirationScope; limit?: number }

const feedPostPath = (id: string, action = '') => `/api/koc-feed/posts/${encodeURIComponent(id)}${action ? `/${action}` : ''}`

const postPath = (id: string, action = '') => `/api/koc/posts/${encodeURIComponent(id)}${action ? `/${action}` : ''}`

const sendJson = (url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) => apiFetch(url, {
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
})

export const kocApi = {
  async listPosts(): Promise<KocPostList> {
    const body = await readJson<KocPostList>(await apiFetch('/api/koc/posts', { cache: 'no-store' }), t('Không tải được bài đăng của bạn.'))
    return { items: body.items ?? [], legacyCount: body.legacyCount }
  },
  /** Sản phẩm được phép gắn: của chính bạn (đang bán hoặc chờ duyệt) và của Fitsy. */
  async listProducts(): Promise<KocItemProduct[]> {
    return (await readJson<{ items: KocItemProduct[] }>(await apiFetch('/api/koc/products', { cache: 'no-store' }), t('Không tải được danh sách sản phẩm.'))).items ?? []
  },
  /** Tạo bản nháp: ảnh gửi ở trường 'images', phần còn lại là JSON ở trường 'data'. */
  async createPost(images: File[], input: KocPostInput): Promise<KocPost> {
    const form = new FormData()
    for (const file of images) form.append('images', await shrinkPhoto(file))
    form.set('data', JSON.stringify(input))
    return readJson(await apiFetch('/api/koc/posts', { method: 'POST', body: form }), t('Không lưu được bài.'))
  },
  async updatePost(id: string, input: KocPostInput): Promise<KocPost> {
    return readJson(await sendJson(postPath(id), 'PATCH', input), t('Không lưu được bài.'))
  },
  async submitPost(id: string): Promise<KocPost> {
    return readJson(await sendJson(postPath(id, 'submit'), 'POST'), t('Không gửi duyệt được bài.'))
  },
  async withdrawPost(id: string): Promise<KocPost> {
    return readJson(await sendJson(postPath(id, 'withdraw'), 'POST'), t('Không rút bài lại được.'))
  },
  /** Phần KOC của các bài trên bảng tin (mọi tài khoản gọi được); chỉ trả bài đã đăng. */
  async feedPosts(ids: string[]): Promise<KocPublicPost[]> {
    if (!ids.length) return []
    const query = encodeURIComponent(ids.slice(0, 60).join(','))
    return (await readJson<{ items: KocPublicPost[] }>(await apiFetch(`/api/koc-feed/posts?ids=${query}`, { cache: 'no-store' }), t('Không tải được món trong bài.'))).items ?? []
  },
  /** Bảng tin "Cảm hứng": bài đã đăng của mọi KOC, mới nhất trước. */
  async inspiration(query: InspirationQuery = {}): Promise<KocFeedPage> {
    const params = new URLSearchParams()
    if (query.cursor) params.set('cursor', query.cursor)
    if (query.styleTags?.length) params.set('style', query.styleTags.join(','))
    if (query.occasionTags?.length) params.set('occasion', query.occasionTags.join(','))
    if (query.scope === 'following') params.set('following', '1')
    if (query.scope === 'saved') params.set('saved', '1')
    if (query.limit) params.set('limit', String(query.limit))
    const search = params.toString()
    const body = await readJson<KocFeedPage>(await apiFetch(`/api/koc-feed/inspiration${search ? `?${search}` : ''}`, { cache: 'no-store' }), t('Không tải được bài cảm hứng.'))
    return { items: body.items ?? [], nextCursor: body.nextCursor ?? null }
  },
  /** Chi tiết một bài KOC; 404 (KocApiError) nếu bài không còn hiện. */
  async feedPost(id: string): Promise<KocFeedPost> {
    return readJson(await apiFetch(feedPostPath(id), { cache: 'no-store' }), t('Không tải được bài.'))
  },
  async savePost(id: string): Promise<boolean> {
    return (await readJson<{ saved: boolean }>(await sendJson(feedPostPath(id, 'save'), 'POST'), t('Không lưu được bài.'))).saved
  },
  async unsavePost(id: string): Promise<boolean> {
    return (await readJson<{ saved: boolean }>(await sendJson(feedPostPath(id, 'save'), 'DELETE'), t('Không bỏ lưu được bài.'))).saved
  },
  async reportItem(id: string, position: number, input: KocReportInput): Promise<KocReportResult> {
    return readJson(await sendJson(feedPostPath(id, `items/${position}/report`), 'POST', input), t('Không gửi được báo cáo.'))
  },
  /** "Muốn mua": sản phẩm đã lưu, mới thêm nhất trước. */
  async wishlist(): Promise<WishlistItem[]> {
    return (await readJson<{ items: WishlistItem[] }>(await apiFetch('/api/koc-feed/wishlist', { cache: 'no-store' }), t('Không tải được danh sách muốn mua.'))).items ?? []
  },
  async addWishlist(productId: string, sourcePostId?: string | null): Promise<boolean> {
    const body = sourcePostId ? { productId, sourcePostId } : { productId }
    return (await readJson<{ wishlisted: boolean }>(await sendJson('/api/koc-feed/wishlist', 'POST', body), t('Không lưu được sản phẩm.'))).wishlisted
  },
  async removeWishlist(productId: string): Promise<boolean> {
    return (await readJson<{ wishlisted: boolean }>(await sendJson(`/api/koc-feed/wishlist/${encodeURIComponent(productId)}`, 'DELETE'), t('Không bỏ lưu được sản phẩm.'))).wishlisted
  },
  async deletePost(id: string): Promise<void> {
    const response = await apiFetch(postPath(id), { method: 'DELETE' })
    if (!response.ok) await readJson(response, t('Không xoá được bài.'))
  },
  /** Số liệu tổng (ẩn danh) trong 7 hoặc 30 ngày. */
  async stats(days: KocStatsRange): Promise<KocStats> {
    return readJson(await apiFetch(`/api/koc/stats?days=${days}`, { cache: 'no-store' }), t('Chưa tải được số liệu.'))
  },
  /** Số liệu một bài của bạn: 7, 30 ngày hoặc từ đầu. */
  async postStats(id: string, days: KocStatsRange | 'all'): Promise<KocPostStats> {
    return readJson(await apiFetch(`${postPath(id, 'stats')}?days=${days}`, { cache: 'no-store' }), t('Chưa tải được số liệu bài.'))
  },
}
