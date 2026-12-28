import { apiFetch } from './api-client'
import { appLocale, t, tServer } from '../i18n'

/** Khớp với /api/shop ở máy chủ (server/shop/router.ts). */
export type ShopProduct = {
  id: string
  platform: 'shopee'
  title: string
  priceVnd: number | null
  imageUrl: string | null
  /** Luôn là /go/:id: máy chủ đếm click rồi chuyển sang link affiliate. */
  buyUrl: string
}

/**
 * 'pending': KOC vừa thêm, chờ admin/kiểm duyệt viên duyệt; 'rejected': bị từ chối (xem reviewNote).
 * Chỉ 'active' hiện trong cửa hàng.
 */
export type ManagedShopProductStatus = 'active' | 'hidden' | 'pending' | 'rejected'

export type ManagedShopProduct = {
  id: string
  ownerId: string
  title: string
  priceVnd: number | null
  imageUrl: string | null
  affiliateUrl: string
  subId: string | null
  status: ManagedShopProductStatus
  /** Lý do từ chối do người duyệt ghi. */
  reviewNote: string | null
  reviewedAt: string | null
  clickCount: number
  createdAt: string
}

export type NewShopProductInput = {
  affiliateUrl: string
  title: string
  priceVnd?: string
  imageUrl?: string
  subId?: string
}

export type ShopImportResult = { created: number; duplicates: number; errors: Array<{ row: number; message: string }> }

const readJson = async <T>(response: Response, fallback: string): Promise<T> => {
  const body = await response.json().catch(() => null) as (T & { message?: string }) | null
  if (!response.ok) throw new Error(tServer(body?.message) ?? fallback)
  return body as T
}

export const shopApi = {
  async list(): Promise<ShopProduct[]> {
    return (await readJson<{ items: ShopProduct[] }>(await apiFetch('/api/shop/products', { cache: 'no-store' }), t('Không tải được cửa hàng.'))).items
  },
  async listManaged(): Promise<ManagedShopProduct[]> {
    return (await readJson<{ items: ManagedShopProduct[] }>(await apiFetch('/api/shop/products/manage', { cache: 'no-store' }), t('Không tải được sản phẩm của bạn.'))).items
  },
  async create(input: NewShopProductInput): Promise<ManagedShopProduct> {
    return readJson(await apiFetch('/api/shop/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }), t('Không thêm được sản phẩm.'))
  },
  async importFile(file: File): Promise<ShopImportResult> {
    const form = new FormData()
    form.append('file', file)
    return readJson(await apiFetch('/api/shop/products/import', { method: 'POST', body: form }), t('Không import được file.'))
  },
  async setStatus(id: string, status: 'active' | 'hidden'): Promise<void> {
    await readJson(await apiFetch(`/api/shop/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }), t('Không cập nhật được sản phẩm.'))
  },
  /** Sửa tên/giá/ảnh. Giá hoặc ảnh để trống thì xoá giá hoặc ảnh. */
  async update(id: string, input: { title: string; priceVnd: string; imageUrl: string }): Promise<void> {
    await readJson(await apiFetch(`/api/shop/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }), t('Không lưu được thay đổi.'))
  },
  async remove(id: string): Promise<void> {
    const response = await apiFetch(`/api/shop/products/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!response.ok) await readJson(response, t('Không xoá được sản phẩm.'))
  },
}

export const formatVnd = (value: number | null) => (value === null ? null : `${value.toLocaleString(appLocale())}₫`)
