import { apiFetch } from './api-client'
import type { ShopProductDetails } from '../../server/shop/types'
import type { WardrobeLanguage } from '../shared/wardrobe/ui-language'

/** Khớp với /api/shop ở máy chủ (server/shop/router.ts). */
export type ShopProduct = {
  id: string
  platform: 'shopee'
  title: string
  priceVnd: number | null
  imageUrl: string | null
  /** Luôn là /go/:id: máy chủ đếm click rồi chuyển sang link affiliate. */
  buyUrl: string
  details?: ShopProductDetails
}

export type ManagedShopProduct = {
  id: string
  ownerId: string
  title: string
  priceVnd: number | null
  imageUrl: string | null
  affiliateUrl: string
  subId: string | null
  status: 'active' | 'hidden'
  clickCount: number
  createdAt: string
  details?: ShopProductDetails | null
}

export type NewShopProductInput = {
  affiliateUrl: string
  title: string
  priceVnd?: string
  imageUrl?: string
  subId?: string
  details?: ShopProductDetails
}

export type ShopImportResult = { created: number; duplicates: number; errors: Array<{ row: number; message: string }> }

const readJson = async <T>(response: Response, fallback: string): Promise<T> => {
  const body = await response.json().catch(() => null) as (T & { message?: string }) | null
  if (!response.ok) throw new Error(body?.message ?? fallback)
  return body as T
}

export const shopApi = {
  async list(): Promise<ShopProduct[]> {
    return (await readJson<{ items: ShopProduct[] }>(await fetch('/api/shop/products', { cache: 'no-store' }), 'Không tải được cửa hàng.')).items
  },
  async listManaged(): Promise<ManagedShopProduct[]> {
    return (await readJson<{ items: ManagedShopProduct[] }>(await fetch('/api/shop/products/manage', { cache: 'no-store' }), 'Không tải được sản phẩm của bạn.')).items
  },
  async create(input: NewShopProductInput): Promise<ManagedShopProduct> {
    return readJson(await apiFetch('/api/shop/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }), 'Không thêm được sản phẩm.')
  },
  async importFile(file: File): Promise<ShopImportResult> {
    const form = new FormData()
    form.append('file', file)
    return readJson(await apiFetch('/api/shop/products/import', { method: 'POST', body: form }), 'Không import được file.')
  },
  async setStatus(id: string, status: 'active' | 'hidden'): Promise<void> {
    await readJson(await apiFetch(`/api/shop/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }), 'Không cập nhật được sản phẩm.')
  },
  /** Giá hoặc ảnh để trống sẽ bị xóa. Bỏ qua details để giữ thông tin hiện tại. */
  async update(id: string, input: { title: string; priceVnd: string; imageUrl: string; details?: ShopProductDetails | null }): Promise<void> {
    await readJson(await apiFetch(`/api/shop/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }), 'Không lưu được thay đổi.')
  },
  async remove(id: string): Promise<void> {
    const response = await apiFetch(`/api/shop/products/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!response.ok) await readJson(response, 'Không xoá được sản phẩm.')
  },
}

export const formatVnd = (value: number | null, language: WardrobeLanguage) =>
  value === null ? null : value.toLocaleString(language, { style: 'currency', currency: 'VND' })
