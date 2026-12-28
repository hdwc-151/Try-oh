type Entry = { count: number; resetAt: number }

/**
 * Đếm số lần hỏng theo khoá trong một khoảng thời gian. Giữ chỗ trước khi thử và trả lại khi không hỏng,
 * để nhiều lượt gửi cùng lúc không lách được giới hạn.
 */
export class FailedAttempts {
  private readonly entries = new Map<string, Entry>()

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly maxEntries = 5_000,
  ) {}

  reserve(key: string): boolean {
    const now = Date.now()
    const current = this.entries.get(key)
    const entry = current && current.resetAt > now ? current : { count: 0, resetAt: now + this.windowMs }
    if (entry.count >= this.max) return false
    entry.count += 1
    this.entries.delete(key)
    this.entries.set(key, entry)
    if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value as string)
    return true
  }

  release(key: string): void {
    const entry = this.entries.get(key)
    if (entry) entry.count = Math.max(0, entry.count - 1)
  }
}
