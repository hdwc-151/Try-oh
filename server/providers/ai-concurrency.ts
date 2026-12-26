export class AiQueueBusyError extends Error {
  constructor(message = 'Hệ thống tạo ảnh đang bận. Vui lòng thử lại sau ít phút.') {
    super(message)
    this.name = 'AiQueueBusyError'
  }
}

type Waiter = { activate: () => void; timer: NodeJS.Timeout }

export class AsyncSemaphore {
  private active = 0
  private readonly waiting: Waiter[] = []

  constructor(
    private readonly limit: number,
    private readonly options: { maxWaiting?: number; waitTimeoutMs?: number } = {},
  ) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('AI concurrency limit must be positive.')
  }

  async run<T>(operation: () => Promise<T>): Promise<T> {
    await this.acquire()
    try {
      return await operation()
    } finally {
      this.release()
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.active += 1
      return Promise.resolve()
    }
    if (this.waiting.length >= (this.options.maxWaiting ?? 8)) {
      return Promise.reject(new AiQueueBusyError())
    }
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        activate: () => {
          clearTimeout(waiter.timer)
          this.active += 1
          resolve()
        },
        timer: setTimeout(() => {
          const index = this.waiting.indexOf(waiter)
          if (index >= 0) this.waiting.splice(index, 1)
          reject(new AiQueueBusyError('Yêu cầu tạo ảnh đã chờ quá lâu. Vui lòng thử lại.'))
        }, this.options.waitTimeoutMs ?? 30_000),
      }
      this.waiting.push(waiter)
    })
  }

  private release() {
    this.active -= 1
    this.waiting.shift()?.activate()
  }
}

const readInt = (name: string, fallback: number, min: number) => {
  const raw = process.env[name]
  const value = raw === undefined || raw.trim() === '' ? Number.NaN : Number(raw)
  return Number.isInteger(value) && value >= min ? value : fallback
}

// Mỗi luồng tạo ảnh một hàng đợi riêng để luồng đông/chậm không chiếm chỗ của luồng khác (vd. tách ảnh
// outfit nhiều món hoặc model Vilao chậm không làm thử đồ phải chờ). Chưa đặt biến riêng thì dùng
// AI_MAX_CONCURRENCY như trước. Số chờ và thời gian chờ áp dụng cho từng hàng.
const sharedLimit = readInt('AI_MAX_CONCURRENCY', 1, 1)
const queueOptions = () => ({
  maxWaiting: readInt('AI_MAX_WAITING_REQUESTS', 8, 0),
  waitTimeoutMs: readInt('AI_QUEUE_TIMEOUT_MS', 30_000, 1),
})

/** Tạo ảnh thử đồ. */
export const tryOnSemaphore = new AsyncSemaphore(readInt('AI_TRYON_CONCURRENCY', sharedLimit, 1), queueOptions())
/** Ảnh sản phẩm ở luồng "Thêm 1 món". */
export const singleItemSemaphore = new AsyncSemaphore(readInt('AI_SINGLE_ITEM_CONCURRENCY', sharedLimit, 1), queueOptions())
/** Ảnh sản phẩm khi tách nhiều món từ ảnh outfit. */
export const outfitItemsSemaphore = new AsyncSemaphore(readInt('AI_OUTFIT_ITEMS_CONCURRENCY', sharedLimit, 1), queueOptions())
