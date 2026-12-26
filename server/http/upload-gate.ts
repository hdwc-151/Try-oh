export class UploadBusyError extends Error {
  constructor(readonly scope: 'user' | 'server') {
    super(`Upload queue is full (${scope}).`)
    this.name = 'UploadBusyError'
  }
}

export type UploadLease = {
  /** Trả lại phần đã giữ dư khi biết dung lượng thật. */
  shrink(bytes: number): void
  release(): void
}

type Waiter = { userId: string; bytes: number; start: () => void }

/**
 * Giới hạn tổng số byte ảnh tải lên đang nằm trong RAM, toàn máy chủ và theo từng người.
 * Quá mức thì chờ trong hàng ngắn; ảnh nhỏ được đi trước ảnh lớn chưa đủ chỗ.
 */
export class UploadGate {
  private total = 0
  private readonly held = new Map<string, number>()
  private readonly waiting = new Set<Waiter>()

  constructor(private readonly limits: {
    totalBytes: number
    userBytes: number
    maxWaiting: number
    maxUserWaiting: number
    waitMs: number
  }) {}

  async acquire(userId: string, bytes: number, signal: AbortSignal): Promise<UploadLease> {
    if (this.fits(userId, bytes)) this.change(userId, bytes)
    else await this.wait(userId, bytes, signal)
    let current = bytes
    return {
      shrink: (next) => {
        if (next >= current) return
        const freed = current - next
        current = next
        this.change(userId, -freed)
      },
      release: () => {
        const freed = current
        current = 0
        if (freed) this.change(userId, -freed)
      },
    }
  }

  private wait(userId: string, bytes: number, signal: AbortSignal): Promise<void> {
    const ownWaiting = [...this.waiting].filter((waiter) => waiter.userId === userId).length
    if (ownWaiting >= this.limits.maxUserWaiting) return Promise.reject(new UploadBusyError('user'))
    if (this.waiting.size >= this.limits.maxWaiting) return Promise.reject(new UploadBusyError('server'))
    return new Promise((resolve, reject) => {
      const leave = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', giveUp)
        this.waiting.delete(waiter)
      }
      const giveUp = () => { leave(); reject(new UploadBusyError('server')) }
      const waiter: Waiter = { userId, bytes, start: () => { leave(); this.change(userId, bytes); resolve() } }
      const timer = setTimeout(giveUp, this.limits.waitMs)
      signal.addEventListener('abort', giveUp)
      this.waiting.add(waiter)
    })
  }

  /** Người (hoặc máy chủ) đang không giữ gì thì luôn nhận, để một lượt lớn hơn hạn mức không chờ mãi. */
  private fits(userId: string, bytes: number) {
    const own = this.held.get(userId) ?? 0
    return (own === 0 || own + bytes <= this.limits.userBytes)
      && (this.total === 0 || this.total + bytes <= this.limits.totalBytes)
  }

  private change(userId: string, delta: number) {
    this.total += delta
    const own = (this.held.get(userId) ?? 0) + delta
    if (own > 0) this.held.set(userId, own)
    else this.held.delete(userId)
    if (delta < 0) for (const waiter of [...this.waiting]) if (this.fits(waiter.userId, waiter.bytes)) waiter.start()
  }
}
