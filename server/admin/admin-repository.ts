import type { PublicUser } from '../auth/auth-store.js'
import type { MaybePromise } from '../storage/maybe-promise.js'
import type { AdminAuditEntry, AdminSummary, AdminUser, SubscriptionPlanId, UserRole, UserStatus } from './types.js'

export interface AdminRepository {
  /**
   * `emailHash`: khi hồ sơ được thấy lần đầu và khớp một tài khoản đã xoá, số lượt miễn phí còn lại của
   * tài khoản đó thay cho 5 lượt mới.
   */
  syncUser(user: PublicUser, bootstrapAdmin: boolean, emailHash?: string): MaybePromise<AdminUser>
  /** Ghi số lượt miễn phí còn lại của tài khoản sắp xoá theo mã băm email (giữ 12 tháng). */
  rememberDeletedAccount(userId: string, emailHash: string): MaybePromise<void>
  /** Email sắp bị đổi khỏi một tài khoản đang dùng: số lượt đi theo tài khoản đó, nên email này không còn lượt nào. */
  rememberReleasedEmail(emailHash: string): MaybePromise<void>
  /**
   * Ghi khoá ảnh của tài khoản sắp xoá vào hàng đợi dọn dẹp với giờ chạy lùi lại, để máy chủ dừng giữa chừng
   * không làm mất danh sách. Nếu xoá tài khoản thất bại, hàng đợi tự bỏ qua ảnh vẫn còn được dùng.
   */
  queueAccountImages(keys: string[]): MaybePromise<void>
  /** Id của mọi admin và moderator. */
  staffIds(): MaybePromise<string[]>
  /** `exactEmail`: chỉ khớp email khi gõ đúng toàn bộ địa chỉ; tên vẫn tìm một phần. */
  listUsers(query: { search?: string; exactEmail?: boolean; role?: UserRole; status?: UserStatus; limit?: number; offset?: number }): MaybePromise<AdminUser[]>
  getUser(id: string): MaybePromise<AdminUser | null>
  updateUser(id: string, changes: { role?: UserRole; status?: UserStatus; creditBalance?: number; subscriptionPlan?: SubscriptionPlanId; kocTrusted?: boolean }, actorId?: string): MaybePromise<AdminUser | null>
  countAdmins(): MaybePromise<number>
  summary(): MaybePromise<AdminSummary>
  addAudit(entry: AdminAuditEntry): MaybePromise<void>
  listAudit(limit: number): MaybePromise<AdminAuditEntry[]>
  close(): MaybePromise<void>
}
