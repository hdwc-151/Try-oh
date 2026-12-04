import type { GarmentCategory } from '../garments/garment.js'

export type ShopPlatform = 'shopee'
export type ShopProductStatus = 'active' | 'hidden'

export const shopCollections = ['local-workshop', 'independent-design', 'small-series'] as const
export type ShopCollection = typeof shopCollections[number]
export const shopDetailTextLimits = { maker: 80, origin: 80, material: 120, sizing: 160, returns: 160, shipping: 140 } as const
export type ShopDetailField = keyof typeof shopDetailTextLimits
export type ShopProductDetails = Partial<Record<ShopDetailField, string>> & {
  collection?: ShopCollection
  garmentCategory?: GarmentCategory
}

export type ShopProduct = {
  id: string
  ownerId: string
  platform: ShopPlatform
  title: string
  priceVnd: number | null
  imageUrl: string | null
  affiliateUrl: string
  subId: string | null
  status: ShopProductStatus
  createdAt: string
  updatedAt: string
  details?: ShopProductDetails | null
}

/** Sản phẩm kèm số lượt bấm mua, chỉ trả cho người quản lý sản phẩm. */
export type ManagedShopProduct = ShopProduct & { clickCount: number }

export type NewShopProduct = Omit<ShopProduct, 'createdAt' | 'updatedAt' | 'status'>

/** Phần được sửa sau khi tạo; link affiliate và Sub_id cố định để link đã gắn Sub_id không bị đổi. */
export type ShopProductEdit = Pick<ShopProduct, 'title' | 'priceVnd' | 'imageUrl' | 'details'>

/** Một dòng đã kiểm tra hợp lệ, chưa gắn id/chủ sở hữu. */
export type ShopProductInput = Pick<ShopProduct, 'title' | 'priceVnd' | 'imageUrl' | 'affiliateUrl' | 'subId' | 'details'>
