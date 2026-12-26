import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { apiBaseUrl, apiRequest } from '@/services/api-client';
import {
  KOC_OCCASION_TAGS,
  KOC_STYLE_TAGS,
  type KocFeedPage,
  type KocFeedPost,
  type KocReportInput,
  type KocReportResult,
  type WishlistItem,
} from '@/types/api';
import { appLocale, t } from '@/i18n';

/**
 * Bài KOC trên app: bảng tin "Cảm hứng", chi tiết bài, lưu bài, "Muốn mua" và báo sản phẩm không đúng.
 * Khớp /api/koc-feed ở máy chủ (server/koc/koc-router.ts, createKocFeedRouter).
 */

export type InspirationScope = 'all' | 'following' | 'saved';
export type InspirationFilters = { scope: InspirationScope; styles: string[]; occasions: string[] };

/** Phần KOC tối thiểu của bài trên bảng tin cũ (GET /api/koc-feed/posts?ids=): chỉ cần biết bài nào là bài KOC. */
export type KocPublicPostSummary = { id: string; items: unknown[] };

export const kocKeys = {
  inspirationAll: ['koc-inspiration'] as const,
  inspiration: (filters: InspirationFilters) => ['koc-inspiration', filters] as const,
  post: (id: string) => ['koc-post', id] as const,
  wishlist: ['koc-wishlist'] as const,
  publicIds: (ids: string[]) => ['koc-public-ids', ids] as const,
};

/**
 * Đường dẫn màn chi tiết bài KOC. Kiểu route của expo-router chưa có koc-post/[id] nên ép kiểu tại một chỗ;
 * màn khác (bình chọn, outfit) dùng hàm này: router.push(kocPostHref(id)).
 */
export const kocPostHref = (id: string) => ('/koc-post/' + encodeURIComponent(id)) as Href;

const PAGE_SIZE = 20;
/** Máy chủ nhận tối đa 60 id mỗi lần (PUBLIC_IDS_LIMIT). */
const PUBLIC_IDS_LIMIT = 60;

const json = (method: 'POST' | 'DELETE', body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

const postPath = (id: string) => '/api/koc-feed/posts/' + encodeURIComponent(id);

export function fetchInspiration(filters: InspirationFilters, cursor: string | null) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (cursor) params.set('cursor', cursor);
  if (filters.styles.length) params.set('style', filters.styles.join(','));
  if (filters.occasions.length) params.set('occasion', filters.occasions.join(','));
  if (filters.scope === 'following') params.set('following', '1');
  if (filters.scope === 'saved') params.set('saved', '1');
  return apiRequest<KocFeedPage>('/api/koc-feed/inspiration?' + params.toString());
}

export const fetchKocPost = (id: string) => apiRequest<KocFeedPost>(postPath(id));

export const setKocPostSaved = (id: string, saved: boolean) =>
  apiRequest<{ saved: boolean }>(postPath(id) + '/save', { method: saved ? 'POST' : 'DELETE' });

export const reportKocItem = (id: string, position: number, input: KocReportInput) =>
  apiRequest<KocReportResult>(`${postPath(id)}/items/${position}/report`, json('POST', input));

export const fetchWishlist = () => apiRequest<{ items: WishlistItem[] }>('/api/koc-feed/wishlist');

export const setWishlisted = (productId: string, wishlisted: boolean, sourcePostId?: string | null) => wishlisted
  ? apiRequest<{ wishlisted: boolean }>('/api/koc-feed/wishlist', json('POST', sourcePostId ? { productId, sourcePostId } : { productId }))
  : apiRequest<{ wishlisted: boolean }>('/api/koc-feed/wishlist/' + encodeURIComponent(productId), { method: 'DELETE' });

/** Những bài trong danh sách là bài KOC đã đăng (dùng để mở màn chi tiết thay vì trình xem ảnh). */
export async function fetchKocPublicIds(ids: string[]) {
  if (!ids.length) return [];
  const query = encodeURIComponent(ids.slice(0, PUBLIC_IDS_LIMIT).join(','));
  const body = await apiRequest<{ items?: KocPublicPostSummary[] }>('/api/koc-feed/posts?ids=' + query);
  return body.items ?? [];
}

/**
 * Mở liên kết mua trong trình duyệt trong app. `buyUrl` là '/go/<id>' trên máy chủ API (không cần đăng nhập),
 * máy chủ chuyển tiếp tới trang bán; không dùng webBaseUrl vì có thể là máy khác.
 */
export async function openBuyLink(buyUrl: string) {
  const url = /^https?:\/\//.test(buyUrl) ? buyUrl : apiBaseUrl + (buyUrl.startsWith('/') ? buyUrl : '/' + buyUrl);
  await WebBrowser.openBrowserAsync(url);
}

export const formatVnd = (value: number | null) => value === null ? null : value.toLocaleString(appLocale()) + t('đ');

const TAG_LABELS = new Map<string, string>([...KOC_STYLE_TAGS, ...KOC_OCCASION_TAGS].map((tag) => [tag.id, tag.label]));
/** Nhãn tiếng Việt của thẻ phong cách/dịp (thẻ lạ thì giữ nguyên). */
export const kocTagLabel = (id: string) => TAG_LABELS.get(id) ?? id;

/* ---------- Cập nhật bộ nhớ đệm sau khi lưu bài / muốn mua / báo ---------- */

/** Ghi trạng thái "đã lưu" vào màn chi tiết và mọi trang bảng tin đang có bài này. */
export function writeSavedToCache(queryClient: QueryClient, postId: string, saved: boolean) {
  queryClient.setQueryData<KocFeedPost>(kocKeys.post(postId), (post) => post ? { ...post, saved } : post);
  queryClient.setQueriesData<InfiniteData<KocFeedPage>>({ queryKey: kocKeys.inspirationAll }, (data) => data && {
    ...data,
    pages: data.pages.map((page) => ({ ...page, items: page.items.map((card) => card.id === postId ? { ...card, saved } : card) })),
  });
}

/** Ghi trạng thái "muốn mua" của một sản phẩm vào mọi bài đang mở có sản phẩm đó. */
export function writeWishlistedToCache(queryClient: QueryClient, productId: string, wishlisted: boolean) {
  queryClient.setQueriesData<KocFeedPost>({ queryKey: ['koc-post'] }, (post) => post && {
    ...post,
    items: post.items.map((item) => item.product?.id === productId ? { ...item, product: { ...item.product, wishlisted } } : item),
  });
}

export function writeReportedToCache(queryClient: QueryClient, postId: string, position: number) {
  queryClient.setQueryData<KocFeedPost>(kocKeys.post(postId), (post) => post && {
    ...post,
    items: post.items.map((item) => item.position === position ? { ...item, reportedByMe: true } : item),
  });
}
