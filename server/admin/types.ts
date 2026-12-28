export type UserRole = 'user' | 'koc' | 'moderator' | 'admin'
export type UserStatus = 'active' | 'suspended'
export type SubscriptionPlanId = 'free' | 'plus' | 'pro' | 'max'

export type AdminUser = {
  id: string
  email: string
  displayName: string
  role: UserRole
  status: UserStatus
  creditBalance: number
  subscriptionPlan: SubscriptionPlanId
  createdAt: string
  lastSeenAt: string | null
  /** "KOC tin cậy": bài gửi duyệt tự đăng và chỉ bị lấy mẫu kiểm tra sau. Chỉ admin đổi. */
  kocTrusted: boolean
}

export type AdminAuditEntry = {
  id: string
  actorId: string
  actorEmail: string
  action: 'user.role_changed' | 'user.status_changed' | 'user.credits_changed' | 'user.plan_changed' | 'user.posts_hidden' | 'report.resolved' | 'report.dismissed' | 'billing.ledger_exported'
    | 'koc_post.approved' | 'koc_post.rejected' | 'koc_post.unpublished' | 'koc_post.sample_passed'
    | 'shop_product.approved' | 'shop_product.rejected' | 'user.koc_trust_changed' | 'feature_flag.changed'
  targetId: string
  details: Record<string, string>
  createdAt: string
}

export type AdminSummary = {
  users: number
  activeUsers: number
  suspendedUsers: number
  kocUsers: number
  moderators: number
  admins: number
}
