import type { ReviewNotificationKind } from './types.js'

/** Thông báo kết quả duyệt bài KOC / sản phẩm: luôn hiện cho người nhận, không lọc theo lời mời hay bình chọn. */
export const reviewNotificationText: Record<ReviewNotificationKind, string> = {
  'koc-post-approved': 'Bài đăng KOC của bạn đã được duyệt.',
  'koc-post-rejected': 'Bài đăng KOC của bạn bị từ chối. Xem lý do trong KOC Studio.',
  'product-approved': 'Sản phẩm bạn đề xuất đã được duyệt.',
  'product-rejected': 'Sản phẩm bạn đề xuất bị từ chối.',
  'koc-post-report-hidden': 'Bài đăng KOC của bạn tạm ẩn vì nhiều người báo sai sản phẩm. Bài đang chờ duyệt lại.',
}

export const isReviewNotification = (kind: string): kind is ReviewNotificationKind =>
  Object.prototype.hasOwnProperty.call(reviewNotificationText, kind)
