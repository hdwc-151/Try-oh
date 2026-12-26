import { describe, expect, it } from 'vitest'
import { nextExpiry } from './plan-time.js'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 25)
const daysAfter = (currentPlan: string | undefined, remainingDays: number | null, nextPlan: 'plus' | 'pro' | 'max') =>
  (nextExpiry(currentPlan, remainingDays === null ? null : new Date(NOW + remainingDays * DAY), nextPlan, NOW).getTime() - NOW) / DAY

describe('nextExpiry', () => {
  it('starts a full period for new and expired subscriptions', () => {
    expect(daysAfter('free', null, 'plus')).toBe(30)
    expect(daysAfter(undefined, null, 'max')).toBe(30)
    expect(daysAfter('max', -5, 'plus')).toBe(30)
  })

  it('adds renewals of the same plan on top of the remaining time', () => {
    expect(daysAfter('plus', 12, 'plus')).toBe(42)
  })

  it('converts the remaining time by price when the plan changes', () => {
    expect(daysAfter('plus', 330, 'max')).toBeCloseTo(30 + 330 * 89_000 / 449_000, 5)
    expect(daysAfter('max', 30, 'plus')).toBeCloseTo(30 + 30 * 449_000 / 89_000, 5)
  })

  it('always returns a whole millisecond, even for very long remaining times', () => {
    const expiry = nextExpiry('max', new Date(NOW + 36_500 * DAY), 'plus', NOW).getTime()
    expect(Number.isSafeInteger(expiry)).toBe(true)
    expect(expiry).toBeGreaterThan(NOW + 36_500 * DAY)
  })
})
