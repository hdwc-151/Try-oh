import { AuthError } from '../auth/auth-service.js'
import { TOO_FAST_MESSAGE } from './limits.js'

/**
 * Mỗi người dùng chạy một việc một lúc, thêm tối đa `maxWaiting` việc chờ. Chờ ở đây không giữ kết nối
 * CSDL; chờ khoá trong giao dịch thì mỗi yêu cầu chiếm một kết nối của pool.
 */
export class UserQueue {
  private readonly lanes = new Map<string, { tail: Promise<void>; size: number }>()

  constructor(private readonly maxWaiting: number) {}

  async run<T>(userId: string, task: () => Promise<T>): Promise<T> {
    const lane = this.lanes.get(userId) ?? { tail: Promise.resolve(), size: 0 }
    if (lane.size > this.maxWaiting) throw new AuthError(429, TOO_FAST_MESSAGE)
    lane.size += 1
    this.lanes.set(userId, lane)
    const result = lane.tail.then(task)
    lane.tail = result.then(() => undefined, () => undefined)
    try {
      return await result
    } finally {
      lane.size -= 1
      if (!lane.size) this.lanes.delete(userId)
    }
  }
}
