export type SubscriptionPlanId = 'free' | 'plus' | 'pro' | 'max'

export type PlanEntitlements = {
  imageCredits: number
  wardrobeItems: number
  savedOutfits: number
  selectedGarments: number
  livePreviewSessions: number
  livePreviewSeconds: number
  livePreviewFastMode: boolean
  /** Số món tối đa AI tách từ một ảnh bộ đồ; 0 = gói không có tính năng tách cả bộ. */
  extractItemsPerPhoto: number
}

export type SubscriptionPlan = {
  id: SubscriptionPlanId
  name: string
  description: string
  monthlyPriceVnd: number
  recommended: boolean
  entitlements: PlanEntitlements
  highlights: string[]
}

export type PlanStatus = {
  planId: SubscriptionPlanId
  planName: string
  unlimited: boolean
  entitlements: PlanEntitlements
}

export type PlanSnapshot = { plans: SubscriptionPlan[]; current: PlanStatus }

/** Số món tách mỗi ảnh khi máy chủ cũ chưa gửi entitlements.extractItemsPerPhoto. */
export const LEGACY_EXTRACT_ITEMS_PER_PHOTO = 5

export const FREE_ENTITLEMENTS: PlanEntitlements = {
  imageCredits: 5,
  wardrobeItems: 20,
  savedOutfits: 10,
  selectedGarments: 2,
  livePreviewSessions: 0,
  livePreviewSeconds: 10,
  livePreviewFastMode: false,
  extractItemsPerPhoto: 0,
}
