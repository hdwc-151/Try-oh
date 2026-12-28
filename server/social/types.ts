/** `creator`: KOL/KOC hoặc admin (có trang công khai). `koc`: đúng tài khoản KOC — không kết bạn, không xin ý kiến. */
export type SocialPerson = { id: string; username: string; name: string; avatar: string; creator?: boolean; koc?: boolean }
export type SocialProfile = SocialPerson & {
  birthDate: string | null
  inviteCode: string
  invitePolicy: 'everyone' | 'known' | 'code'
  defaultVisibility: 'private' | 'friends'
  /** Ai xem được trang cá nhân. Hồ sơ KOL/KOC luôn công khai. */
  profileVisibility: 'everyone' | 'friends' | 'private'
}
export type FriendRequest = { id: string; from: SocialPerson; to: SocialPerson; createdAt: number }
export type FriendGroup = { id: string; ownerId: string; name: string; members: SocialPerson[] }
export type SharedOutfit = {
  id: string; frontImageUrl: string; backImageUrl: string | null; official: boolean
  /**
   * Bộ đồ phối lại từ bài KOC. Chỉ có khi chủ bộ đồ bật "Ghi nguồn cảm hứng", bài còn đăng,
   * và cả người xem lẫn chủ bộ đồ không có chặn (hai chiều) với KOC.
   */
  inspiration?: { postId: string; koc: { id: string; name: string; username: string } }
}
export type SocialVisibility = 'private' | 'friends' | 'groups' | 'public'
export type SocialPost = {
  id: string
  owner: SocialPerson
  caption: string
  imageUrls: string[]
  visibility: SocialVisibility
  groupIds: string[]
  createdAt: number
  creator: boolean
}
export type SocialCreator = {
  person: SocialPerson
  following: boolean
  /** Chỉ có khi `person` là chính người xem; không lộ số người theo dõi của người khác. */
  followerCount?: number
}
/** Hồ sơ người khác: bạn bè, hoặc KOL/KOC (hồ sơ công khai). */
export type SocialProfileView = {
  person: SocialPerson
  outfits: SharedOutfit[]
  posts: SocialPost[]
  /** Chỉ có khi người xem là chủ hồ sơ (không lộ số người theo dõi/đang theo dõi của người khác). */
  followerCount?: number
  followingCount?: number
  following: boolean
  friend: boolean
  /** Bình chọn của chủ hồ sơ mà người xem được phép thấy. */
  polls: SocialPoll[]
  /** true: chủ hồ sơ giới hạn người xem; chỉ có tên và ảnh đại diện. */
  locked: boolean
}
export type OutfitPolicy = { outfitId: string; visibility: 'private' | 'friends' | 'groups'; groupIds: string[]; official: boolean }
/** Ai nhận bình chọn: công khai / bạn bè / bạn bè ngoại trừ / cụ thể. */
export type PollAudience = 'public' | 'friends' | 'friends_except' | 'specific'
export type SocialPoll = {
  id: string; owner: SocialPerson; title: string; createdAt: number; expiresAt: number; closed: boolean;
  outfits: SharedOutfit[]; recipients: SocialPerson[]; votes: { user: SocialPerson; outfitId: string }[];
  myVote: string | null; winnerId: string | null;
  /** Quyền riêng tư; chỉ gửi cho người tạo bình chọn. */
  audience?: PollAudience;
}
/**
 * Thông báo kết quả duyệt bài KOC / sản phẩm KOC đề xuất (luồng server/koc).
 * 'koc-post-report-hidden': bài tạm ẩn vì nhiều người báo sai sản phẩm, đang chờ duyệt lại.
 */
export type ReviewNotificationKind = 'koc-post-approved' | 'koc-post-rejected' | 'product-approved' | 'product-rejected' | 'koc-post-report-hidden'
export type SocialNotification = { id: string; kind: 'request' | 'poll' | 'result' | ReviewNotificationKind; text: string; targetId: string; read: boolean; createdAt: number }
export type SocialSnapshot = {
  me: SocialProfile; friends: SocialPerson[]; incoming: FriendRequest[]; outgoing: FriendRequest[];
  groups: FriendGroup[]; polls: SocialPoll[]; blocked: SocialPerson[]; notifications: SocialNotification[];
  policies: OutfitPolicy[];
  /** Giờ máy chủ (epoch ms) lúc trả snapshot qua /api/social. */
  serverTime?: number;
  posts: SocialPost[]; creatorFeed: SocialPost[]; creators: SocialCreator[]; followingIds: string[];
  /** Tổng số người đang theo dõi tôi (chỉ KOL/KOC mới có). Không có danh sách người theo dõi. */
  followerCount: number;
  /** KOL/KOC tôi đang theo dõi. */
  following: SocialPerson[];
}
