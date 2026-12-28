import { MAX_NEW_VOTERS_PER_NETWORK } from './limits.js'

/** Link bình chọn sống tối đa 24 giờ, nên quá mốc này số đếm không còn tác dụng. */
const KEEP_MS = 24 * 3600000
const MAX_ENTRIES = 50_000

/** Đếm người bỏ phiếu mới theo từng cặp (link, mạng). Mỗi lượt không gửi cookie là một khách mới. */
export class NewVoterLimit {
  private readonly counts = new Map<string, { voters: number; until: number }>()

  /** Giữ một suất; false khi mạng này đã đủ người mới cho link đó. */
  take(key: string): boolean {
    const now = Date.now()
    // Map giữ thứ tự thêm vào và mọi mục sống lâu như nhau, nên mục cũ nhất luôn đứng đầu.
    for (const [oldest, entry] of this.counts) {
      if (entry.until > now && this.counts.size < MAX_ENTRIES) break
      this.counts.delete(oldest)
    }
    const entry = this.counts.get(key) ?? { voters: 0, until: now + KEEP_MS }
    if (entry.voters >= MAX_NEW_VOTERS_PER_NETWORK) return false
    entry.voters += 1
    this.counts.set(key, entry)
    return true
  }

  /** Trả lại suất khi phiếu không được ghi. */
  giveBack(key: string): void {
    const entry = this.counts.get(key)
    if (!entry) return
    entry.voters -= 1
    if (entry.voters <= 0) this.counts.delete(key)
  }
}
