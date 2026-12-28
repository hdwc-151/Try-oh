import { SUBSCRIPTION_PLANS, isSubscriptionPlanId } from '../plans/catalog.js'
import type { SubscriptionPlanId } from '../plans/types.js'

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000

/** Đổi thời gian còn lại của gói cũ sang gói mới theo giá (BigInt: mili giây × giá có thể vượt 2^53). */
const convertRemainingMs = (remainingMs: number, currentPlan: string | undefined, nextPlan: SubscriptionPlanId): number => {
  if (currentPlan === nextPlan || !isSubscriptionPlanId(currentPlan)) return remainingMs
  const nextPrice = SUBSCRIPTION_PLANS[nextPlan].monthlyPriceVnd
  if (nextPrice <= 0) return remainingMs
  return Number(BigInt(remainingMs) * BigInt(SUBSCRIPTION_PLANS[currentPlan].monthlyPriceVnd) / BigInt(nextPrice))
}

/** Hạn mới sau khi mua thêm một chu kỳ `nextPlan`. */
export const nextExpiry = (currentPlan: string | undefined, currentExpiry: Date | null, nextPlan: SubscriptionPlanId, now = Date.now()): Date => {
  const remainingMs = Math.max(0, (currentExpiry?.getTime() ?? now) - now)
  return new Date(now + convertRemainingMs(remainingMs, currentPlan, nextPlan) + PERIOD_MS)
}
