import { buildRateLimitKey, type RateLimitStore } from '../http/rate-limit.js'
import { ImageProviderError } from './image-provider-error.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** Gọi ngay trước mỗi lời gọi AI trả tiền; ném ImageProviderError 429 khi cả hệ thống đã hết trần trong ngày. */
export type SpendingCeiling = () => Promise<void>

/** Trần chung 24 giờ (AI_DAILY_REQUEST_LIMIT), dùng chung giữa các instance qua `store`. Không có `max` thì tắt. */
export const createSpendingCeiling = (store: RateLimitStore, max: number | undefined): SpendingCeiling => async () => {
  if (!max) return
  const { count } = await store.consume(buildRateLimitKey('ai.global.daily', 'all'), DAY_MS)
  if (count > max) {
    throw new ImageProviderError('quota_exceeded', 429, 'Hệ thống đã đạt giới hạn tạo ảnh trong ngày. Vui lòng thử lại sau.')
  }
}
