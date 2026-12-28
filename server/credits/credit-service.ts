import { randomUUID } from 'node:crypto'
import type { PublicUser } from '../auth/auth-store.js'
import { AuthError } from '../auth/auth-service.js'
import type { CreditRepository } from './credit-repository.js'
import { DEFAULT_IMAGE_CREDITS, type CreditReservation, type CreditStatus } from './types.js'
import type { PlanService } from '../plans/plan-service.js'

const outOfCredits = () => new AuthError(402, 'Bạn đã dùng hết lượt tạo ảnh. Hãy đăng ký gói phù hợp để tiếp tục.')

export class CreditService {
  /** Khoá các lượt tách đồ đang chạy trong tiến trình này. */
  private readonly runningHolds = new Set<string>()
  private isDraining = false

  constructor(private readonly repository: CreditRepository, private readonly plans?: PlanService) {}

  async status(user: PublicUser): Promise<CreditStatus> {
    if (user.role === 'admin') {
      return { remaining: null, limit: DEFAULT_IMAGE_CREDITS, unlimited: true }
    }
    const remaining = await this.repository.getBalance(user.id)
    if (remaining === null) throw new Error('Không tìm thấy hồ sơ credit của người dùng.')
    const limit = this.plans ? (await this.plans.status(user)).entitlements.imageCredits : DEFAULT_IMAGE_CREDITS
    return { remaining, limit, unlimited: false }
  }

  /**
   * `key`: khoá cố định của lượt trừ (vd. gắn với Idempotency-Key của lượt tạo ảnh), để việc dọn
   * yêu cầu bị ngắt giữa chừng hoàn đúng lượt này. Không truyền thì dùng khoá ngẫu nhiên.
   */
  async reserve(user: PublicUser, amount: number, key: string = randomUUID()): Promise<CreditReservation> {
    return this.consume(user, amount, key, false)
  }

  private async consume(user: PublicUser, amount: number, key: string, hold: boolean): Promise<CreditReservation> {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Số credit cần trừ không hợp lệ.')
    if (user.role === 'admin') return { amount, charged: false }
    if (this.plans) await this.plans.status(user)
    const remaining = await this.repository.tryConsume(user.id, amount, key, hold)
    if (remaining === null) throw outOfCredits()
    return { amount, charged: true, key }
  }

  /** Báo hết lượt (402) mà không trừ gì. */
  async assertAvailable(user: PublicUser): Promise<void> {
    const { unlimited, remaining } = await this.status(user)
    if (!unlimited && (remaining ?? 0) <= 0) throw outOfCredits()
  }

  /**
   * Giữ credit cho một lượt tách đồ. Lượt chạy nền có thể bị deploy/crash cắt ngang nên được ghi bền vững:
   * luôn kết thúc bằng finishExtraction, nếu không sweepExtractions sẽ hoàn lại.
   */
  async reserveExtraction(user: PublicUser, amount: number): Promise<CreditReservation> {
    const key = randomUUID()
    this.runningHolds.add(key)
    try {
      const reservation = await this.consume(user, amount, key, true)
      if (!reservation.charged) this.runningHolds.delete(key)
      return reservation
    } catch (error) {
      this.runningHolds.delete(key)
      throw error
    }
  }

  /** Đóng lượt tách đồ, hoàn phần chưa dùng. Không bao giờ ném lỗi: ghi hỏng thì sweepExtractions hoàn sau. */
  async finishExtraction(user: PublicUser, reservation: CreditReservation, used: number): Promise<void> {
    if (!reservation.charged || !reservation.key) return
    try {
      await this.repository.settleHold(user.id, reservation.key, Math.max(0, reservation.amount - used))
    } catch (error) {
      console.error('[AI Extract] Could not settle reserved credits:', error instanceof Error ? error.message : 'Unknown error')
    } finally {
      this.runningHolds.delete(reservation.key)
    }
  }

  /** Máy chủ đang tắt: kết quả chỉ nằm trong bộ nhớ sẽ mất, không ai nhận được nữa. */
  get draining(): boolean {
    return this.isDraining
  }

  startDraining(): void {
    this.isDraining = true
  }

  /** Chờ các lượt tách đồ của tiến trình này kết thúc, tối đa `maxWaitMs` (dùng khi tắt máy chủ). */
  async waitForExtractions(maxWaitMs: number): Promise<void> {
    const deadline = Date.now() + maxWaitMs
    while (this.runningHolds.size && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 200))
  }

  /**
   * Hoàn các lượt tách đồ bị cắt ngang; trả số lượt đã hoàn. Phải gọi thường xuyên hơn `olderThanMs` nhiều lần:
   * mỗi lần gọi cũng báo các lượt của tiến trình này còn chạy, để không bản nào hoàn nhầm.
   */
  async sweepExtractions(olderThanMs: number): Promise<number> {
    if (this.runningHolds.size) await this.repository.touchHolds([...this.runningHolds])
    let refunded = 0
    for (const hold of await this.repository.listStaleHolds(olderThanMs)) {
      if (this.runningHolds.has(hold.key)) continue
      if (await this.repository.settleHold(hold.userId, hold.key, hold.amount)) refunded += 1
    }
    return refunded
  }

  async refund(user: PublicUser, reservation: CreditReservation): Promise<void> {
    if (!reservation.charged) return
    await this.repository.refund(user.id, reservation.amount, reservation.key)
  }

  /** Hoàn lượt trừ theo khoá khi không còn đối tượng người dùng (dọn yêu cầu bị ngắt). Hoàn lặp lại không cộng thêm. */
  async refundByKey(userId: string, amount: number, key: string): Promise<void> {
    await this.repository.refund(userId, amount, key)
  }

  close() {
    return this.repository.close()
  }
}
