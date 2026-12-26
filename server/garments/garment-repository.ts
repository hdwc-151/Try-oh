import type { GarmentRecord, UpdateGarmentInput } from './garment.js'
import type { MaybePromise } from '../storage/maybe-promise.js'
import type { ListOptions } from '../http/pagination.js'

export interface GarmentRepository {
  list(userId: string, options?: ListOptions): MaybePromise<GarmentRecord[]>
  count(userId: string): MaybePromise<number>
  findById(userId: string, id: string): MaybePromise<GarmentRecord | null>
  create(garment: GarmentRecord): MaybePromise<GarmentRecord>
  createIfBelowLimit(garment: GarmentRecord, maxItems: number): MaybePromise<GarmentRecord | null>
  update(userId: string, id: string, input: UpdateGarmentInput): MaybePromise<GarmentRecord | null>
  /**
   * Các món chưa có thuộc tính AI hoặc thuộc tính cũ hơn phiên bản hiện tại, mới nhất trước.
   * `withinRecent`: chỉ xét trong N món mới nhất của người dùng (giới hạn theo gói).
   */
  listMissingAttributes(userId: string, limit: number, withinRecent?: number): MaybePromise<GarmentRecord[]>
  /**
   * Món của mọi tài khoản có thể còn thiếu kiểu món/độ ôm/chất liệu mà model cục bộ chưa xem
   * (lọc thô; LocalAttributeModel lọc lại). Dùng cho lượt quét lúc khởi động.
   */
  listForLocalAttributes?(limit: number): MaybePromise<GarmentRecord[]>
  /** Thuộc tính model đã chấm cho một ảnh giống hệt (theo SHA-256), ở bất kỳ tài khoản nào. */
  findAttributesByImageHash?(imageHash: string): MaybePromise<unknown | null>
  delete(userId: string, id: string): MaybePromise<boolean>
  close(): MaybePromise<void>
}
