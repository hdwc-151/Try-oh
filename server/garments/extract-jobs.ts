import { randomUUID } from 'node:crypto'
import { AuthError } from '../auth/auth-service.js'
import { AiQueueBusyError } from '../providers/ai-concurrency.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { reportError } from '../observability.js'

export type ExtractJobView<T> =
  | { status: 'running' }
  | { status: 'done'; result: T }
  | { status: 'failed'; statusCode: number; message: string }

type Job<T> = { userId: string; view: ExtractJobView<T>; expiresAt: number }

/** Kết quả giữ lại sau khi xong, đủ để người dùng mở lại cửa sổ hoặc tải lại trang rồi nhận về. */
const FINISHED_TTL_MS = 60 * 60 * 1000
/** Lượt đang chạy quá lâu (máy chủ treo giữa chừng) thì coi như hỏng để client không chờ mãi. */
const RUNNING_TTL_MS = 15 * 60 * 1000

const failure = (error: unknown): { statusCode: number; message: string } => {
  if (error instanceof ImageProviderError) return { statusCode: error.statusCode, message: error.publicMessage }
  if (error instanceof AuthError) return { statusCode: error.statusCode, message: error.publicMessage }
  if (error instanceof AiQueueBusyError) return { statusCode: 503, message: error.message }
  reportError(error, { source: 'ai-extract-job' })
  return { statusCode: 500, message: 'Máy chủ gặp lỗi. Vui lòng thử lại.' }
}

/**
 * Lượt tách đồ chạy nền trong tiến trình máy chủ: request trả mã lượt ngay, client hỏi lại trạng thái.
 * Đóng cửa sổ hay tải lại trang không làm mất kết quả (client lưu mã lượt). Chỉ giữ trong bộ nhớ:
 * máy chủ khởi động lại thì lượt đang chạy mất (client báo tách lại), giống request đồng bộ trước đây.
 */
export class ExtractJobRegistry<T> {
  private readonly jobs = new Map<string, Job<T>>()

  constructor(private readonly now: () => number = Date.now) {}

  start(userId: string, run: () => Promise<T>): string {
    this.sweep()
    const id = randomUUID()
    const job: Job<T> = { userId, view: { status: 'running' }, expiresAt: this.now() + RUNNING_TTL_MS }
    this.jobs.set(id, job)
    void run().then(
      (result) => { job.view = { status: 'done', result }; job.expiresAt = this.now() + FINISHED_TTL_MS },
      (error: unknown) => { job.view = { status: 'failed', ...failure(error) }; job.expiresAt = this.now() + FINISHED_TTL_MS },
    )
    return id
  }

  /** Chỉ chủ lượt mới xem được; lượt lạ, của người khác hoặc đã hết hạn đều trả null. */
  get(userId: string, id: string): ExtractJobView<T> | null {
    this.sweep()
    const job = this.jobs.get(id)
    return job && job.userId === userId ? job.view : null
  }

  private sweep() {
    const now = this.now()
    for (const [id, job] of this.jobs) {
      if (job.expiresAt > now) continue
      if (job.view.status === 'running') {
        job.view = { status: 'failed', statusCode: 504, message: 'Tách đồ quá lâu. Vui lòng thử lại.' }
        job.expiresAt = now + FINISHED_TTL_MS
      } else {
        this.jobs.delete(id)
      }
    }
  }
}
