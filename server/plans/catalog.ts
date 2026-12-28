import type { SubscriptionPlan, SubscriptionPlanId } from './types.js'

export const SUBSCRIPTION_PLANS: Readonly<Record<SubscriptionPlanId, SubscriptionPlan>> = {
  free: {
    id: 'free', name: 'Free', description: 'Dùng thử các tính năng cốt lõi của Fitsy.', monthlyPriceVnd: 0, recommended: false,
    // 2 món + ảnh toàn thân = 3 ảnh tham chiếu, mức tối đa của gói Free.
    entitlements: { imageCredits: 5, wardrobeItems: 20, savedOutfits: 10, selectedGarments: 2, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false, extractItemsPerPhoto: 0 },
    highlights: ['5 ảnh tạo thử trọn đời', 'Tủ đồ 20 món', 'Lưu 10 outfit'],
  },
  plus: {
    id: 'plus', name: 'Plus', description: 'Cho người dùng thử đồ thường xuyên.', monthlyPriceVnd: 89_000, recommended: false,
    entitlements: { imageCredits: 60, wardrobeItems: 100, savedOutfits: 50, selectedGarments: 5, livePreviewSessions: 3, livePreviewSeconds: 10, livePreviewFastMode: false, extractItemsPerPhoto: 5 },
    highlights: ['60 ảnh mỗi chu kỳ', 'Tủ đồ 100 món', 'Lưu 50 outfit', 'Tách tối đa 5 món mỗi ảnh bộ đồ', '3 lượt thử trực tiếp bằng camera / 30 ngày'],
  },
  pro: {
    id: 'pro', name: 'Pro', description: 'Không gian lớn cho sáng tạo nội dung và phối đồ.', monthlyPriceVnd: 199_000, recommended: true,
    entitlements: { imageCredits: 200, wardrobeItems: 300, savedOutfits: 150, selectedGarments: 8, livePreviewSessions: 10, livePreviewSeconds: 10, livePreviewFastMode: true, extractItemsPerPhoto: 10 },
    highlights: ['200 ảnh mỗi chu kỳ', 'Tủ đồ 300 món', 'Lưu 150 outfit', 'Tách tối đa 10 món mỗi ảnh bộ đồ', '10 lượt thử trực tiếp bằng camera / 30 ngày'],
  },
  max: {
    id: 'max', name: 'Max', description: 'Hạn mức cao cho KOC và người dùng chuyên nghiệp.', monthlyPriceVnd: 449_000, recommended: false,
    // 9 món + ảnh toàn thân = 10 ảnh, mức tối đa FLUX nhận mỗi lần tạo.
    entitlements: { imageCredits: 600, wardrobeItems: 1_000, savedOutfits: 500, selectedGarments: 9, livePreviewSessions: 30, livePreviewSeconds: 10, livePreviewFastMode: true, extractItemsPerPhoto: 20 },
    highlights: ['600 ảnh mỗi chu kỳ', 'Tủ đồ 1.000 món', 'Lưu 500 outfit', 'Tách tối đa 20 món mỗi ảnh bộ đồ', '30 lượt thử trực tiếp bằng camera / 30 ngày'],
  },
}

const subscriptionPlanIds = Object.keys(SUBSCRIPTION_PLANS) as SubscriptionPlanId[]
export const isSubscriptionPlanId = (value: unknown): value is SubscriptionPlanId =>
  typeof value === 'string' && subscriptionPlanIds.includes(value as SubscriptionPlanId)
export const planCatalog = (): SubscriptionPlan[] => subscriptionPlanIds.map((id) => SUBSCRIPTION_PLANS[id])
