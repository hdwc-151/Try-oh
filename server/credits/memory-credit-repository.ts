import type { CreditHold, CreditRepository } from './credit-repository.js'
import { DEFAULT_IMAGE_CREDITS } from './types.js'

export class MemoryCreditRepository implements CreditRepository {
  private readonly balances = new Map<string, number>()
  private readonly holds = new Map<string, CreditHold & { touchedAt: number }>()

  getBalance(userId: string): number {
    return this.balances.get(userId) ?? DEFAULT_IMAGE_CREDITS
  }

  tryConsume(userId: string, amount: number, key?: string, hold = false): number | null {
    const current = this.getBalance(userId)
    if (current < amount) return null
    const next = current - amount
    this.balances.set(userId, next)
    if (hold && key) this.holds.set(key, { userId, key, amount, touchedAt: Date.now() })
    return next
  }

  refund(userId: string, amount: number): number {
    const next = this.getBalance(userId) + amount
    this.balances.set(userId, next)
    return next
  }

  settleHold(userId: string, key: string, refundAmount: number): boolean {
    if (this.holds.get(key)?.userId !== userId) return false
    this.holds.delete(key)
    if (refundAmount > 0) this.refund(userId, refundAmount)
    return true
  }

  touchHolds(keys: string[]): void {
    for (const key of keys) {
      const hold = this.holds.get(key)
      if (hold) hold.touchedAt = Date.now()
    }
  }

  listStaleHolds(olderThanMs: number): CreditHold[] {
    const cutoff = Date.now() - olderThanMs
    return [...this.holds.values()]
      .filter((hold) => hold.touchedAt < cutoff)
      .map(({ userId, key, amount }) => ({ userId, key, amount }))
  }

  close(): void {}
}
