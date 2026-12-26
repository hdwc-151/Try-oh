import type { MaybePromise } from '../storage/maybe-promise.js'

/** Lượt tách đồ còn giữ credit, ghi bền vững để hoàn lại khi máy chủ dừng giữa chừng. */
export type CreditHold = { userId: string; key: string; amount: number }

export interface CreditRepository {
  getBalance(userId: string): MaybePromise<number | null>
  /**
   * Trừ credit; `key` gắn lượt trừ với các lượt hoàn sau này. `hold`: ghi thêm lượt giữ chỗ trong cùng
   * giao dịch (bắt buộc có `key`), phải đóng bằng settleHold.
   */
  tryConsume(userId: string, amount: number, key?: string, hold?: boolean): MaybePromise<number | null>
  /**
   * Hoàn credit. Có `key` thì chỉ hoàn phần còn lại của lượt trừ cùng khoá (tổng hoàn không vượt số đã trừ):
   * hoàn lặp lại hoặc song song không cộng thêm credit, trả null.
   */
  refund(userId: string, amount: number, key?: string): MaybePromise<number | null>
  /** Đóng lượt giữ chỗ và hoàn `refundAmount` trong cùng giao dịch; false khi lượt đã đóng trước đó (không hoàn gì). */
  settleHold(userId: string, key: string, refundAmount: number): MaybePromise<boolean>
  /** Báo các lượt giữ chỗ này vẫn đang chạy. */
  touchHolds(keys: string[]): MaybePromise<void>
  listStaleHolds(olderThanMs: number): MaybePromise<CreditHold[]>
  close(): MaybePromise<void>
}
