export type ShopPlatform = 'shopee'
/**
 * 'pending': KOC đề xuất, chờ admin/moderator duyệt; 'rejected': bị từ chối (xem reviewNote).
 * Chỉ 'active' hiện trong cửa hàng và mua được qua /go/:id.
 */
export type ShopProductStatus = 'active' | 'hidden' | 'pending' | 'rejected'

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
  /** Ghi chú của người duyệt (lý do từ chối). */
  reviewNote: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  createdAt: string
  updatedAt: string
}

/** Sản phẩm kèm số lượt bấm mua, chỉ trả cho người quản lý sản phẩm. */
export type ManagedShopProduct = ShopProduct & { clickCount: number }

/** KOC tạo thì 'pending', admin tạo thì 'active' (mặc định). */
export type NewShopProduct = Omit<ShopProduct, 'createdAt' | 'updatedAt' | 'status' | 'reviewNote' | 'reviewedBy' | 'reviewedAt'> & {
  status?: 'active' | 'pending'
}

/** Một dòng đã kiểm tra hợp lệ, chưa gắn id/chủ sở hữu. */
/** Phần được sửa sau khi tạo; link affiliate và Sub_id cố định để link đã gắn Sub_id không bị đổi. */
export type ShopProductEdit = Pick<ShopProduct, 'title' | 'priceVnd' | 'imageUrl'>
export type ShopProductInput =Pick<ShopProduct, 'title' | 'priceVnd' | 'imageUrl' | 'affiliateUrl' | 'subId'>
