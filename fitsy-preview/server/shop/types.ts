export type ShopPlatform = 'shopee'
export type ShopProductStatus = 'active' | 'hidden'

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
}

/** Sản phẩm kèm số lượt bấm mua, chỉ trả cho người quản lý sản phẩm. */
export type ManagedShopProduct = ShopProduct & { clickCount: number }

export type NewShopProduct = Omit<ShopProduct, 'createdAt' | 'updatedAt' | 'status'>

/** Một dòng đã kiểm tra hợp lệ, chưa gắn id/chủ sở hữu. */
/** Phần được sửa sau khi tạo; link affiliate và Sub_id cố định để link đã gắn Sub_id không bị đổi. */
export type ShopProductEdit = Pick<ShopProduct, 'title' | 'priceVnd' | 'imageUrl'>
export type ShopProductInput =Pick<ShopProduct, 'title' | 'priceVnd' | 'imageUrl' | 'affiliateUrl' | 'subId'>
