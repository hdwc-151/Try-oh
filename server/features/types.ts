/**
 * Cờ tính năng bật/tắt từ trang admin, không cần sửa code hay build lại.
 * File chỉ chứa kiểu và hằng (web import được, không kéo theo thư viện Node).
 */
export const FEATURE_KEYS = ['koc', 'shop', 'social', 'ai_extract', 'try_on', 'live_preview', 'recommendations', 'billing', 'lookbook', 'follow', 'landing'] as const
export type FeatureKey = typeof FEATURE_KEYS[number]
export type FeatureFlags = Record<FeatureKey, boolean>

/** Tính năng chưa mở cho người dùng: tắt cho tới khi admin bật. */
export const OFF_BY_DEFAULT = { lookbook: false, follow: false, landing: false } as const satisfies Partial<FeatureFlags>

export const FEATURE_INFO: Record<FeatureKey, { label: string; description: string }> = {
  koc: { label: 'KOL/KOC', description: 'KOC Studio, tab Cảm hứng, bài KOC, phối lại, "Muốn mua", duyệt bài KOC.' },
  shop: { label: 'Cửa hàng', description: 'Trang cửa hàng và link mua sản phẩm.' },
  social: { label: 'Mạng xã hội', description: 'Bảng tin, bạn bè, bình chọn, đăng bài.' },
  ai_extract: { label: 'Tách đồ bằng AI', description: 'Thêm món từ ảnh bằng AI (tốn chi phí AI).' },
  try_on: { label: 'Thử đồ AI', description: 'Tạo ảnh thử đồ trong phòng thử (tốn chi phí AI).' },
  live_preview: { label: 'Thử đồ trực tiếp', description: 'Phiên thử đồ qua camera (tốn chi phí AI).' },
  recommendations: { label: 'Gợi ý outfit', description: 'Gợi ý phối đồ theo thời tiết và hoàn cảnh.' },
  billing: { label: 'Thanh toán', description: 'Tạo đơn mua gói mới (webhook thanh toán vẫn chạy).' },
  lookbook: { label: 'Lookbook', description: 'Nút "Lưu ảnh" tải bộ gợi ý thành ảnh Lookbook (mới có trên web).' },
  follow: { label: 'Theo dõi KOL/KOC', description: 'Nút Theo dõi, số người theo dõi, lọc "Đang theo dõi". Tắt thì chỉ còn kết bạn, dữ liệu cũ vẫn giữ.' },
  landing: { label: 'Trang giới thiệu', description: 'Trang đầu tiên khách thấy khi mở web. Tắt thì khách vào thẳng trang đăng nhập.' },
}

/** Một cờ như trang admin thấy: giá trị hiện tại, giá trị mặc định khi chưa ai đổi, ai đổi gần nhất. */
export type FeatureFlagView = {
  key: FeatureKey
  label: string
  description: string
  enabled: boolean
  defaultEnabled: boolean
  updatedAt: string | null
  updatedBy: string | null
}

export const isFeatureKey = (value: unknown): value is FeatureKey => typeof value === 'string' && (FEATURE_KEYS as readonly string[]).includes(value)
