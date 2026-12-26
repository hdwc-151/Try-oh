import { t } from '@/i18n';
// onepiece: đồ một mảnh che cả thân trên lẫn thân dưới (váy liền, jumpsuit, kimono, áo dài…).
export type GarmentCategory = 'tops' | 'outerwear' | 'bottoms' | 'onepiece' | 'shoes' | 'accessories';

/** Thuộc tính AI đọc từ ảnh lúc tách đồ (khớp server/garments/garment-attributes.ts). */
export type GarmentAttributes = {
  styles: ('casual' | 'street' | 'sport' | 'office' | 'formal' | 'party' | 'traditional' | 'cosplay' | 'loungewear')[];
  formality: 1 | 2 | 3 | 4 | 5;
  warmth: 1 | 2 | 3 | 4 | 5;
  colors: string[];
  pattern: 'solid' | 'striped' | 'checked' | 'floral' | 'graphic' | 'print' | 'other';
  seasons: ('spring' | 'summer' | 'autumn' | 'winter')[];
  coverage: ('head' | 'neck' | 'torso' | 'arms' | 'waist' | 'legs' | 'feet' | 'hands' | 'carry')[];
  layer: 'base' | 'mid' | 'outer' | null;
  /** Các món tách từ cùng một ảnh outfit có chung mã bộ. */
  setId: string | null;
  source: 'vision' | 'inferred' | 'user';
  /** 2: có phom, độ dài, chất liệu… (bộ luật gợi ý dùng); thiếu hoặc 1: cần phân tích lại. */
  version?: 1 | 2;
};

export type PageResponse<T> = {
  items: T[];
  total: number;
  nextOffset: number | null;
};

export type Garment = {
  id: string;
  name: string;
  category: GarmentCategory;
  frontOriginalUrl: string;
  frontProcessedUrl: string;
  backOriginalUrl: string | null;
  backProcessedUrl: string | null;
  createdAt: string;
  /** null/thiếu: món thêm trước khi có tính năng, bộ máy gợi ý tự suy ra từ tên. */
  attributes?: GarmentAttributes | null;
};

export type PersonImage = {
  id: 'current';
  imageUrl: string;
  width: number;
  height: number;
  warnings: string[];
  createdAt: string;
};

/** Một ảnh toàn thân đã dùng gần đây (tối đa `max`, tính cả ảnh đang dùng). */
export type PersonImageHistoryItem = {
  id: string;
  imageUrl: string;
  width: number;
  height: number;
  createdAt: string;
  lastUsedAt: string;
  active: boolean;
  /** Ảnh này có kết quả thử đồ sẽ hiện lại khi chọn. */
  hasResults: boolean;
};
export type PersonImageHistory = { items: PersonImageHistoryItem[]; max: number };

export type TryOnResult = { angle: 'front' | 'back'; imageUrl: string; createdAt: string };
export type CreditStatus = { remaining: number | null; limit: number; unlimited: boolean };
export type SavedOutfit = {
  id: string;
  title?: string;
  frontImageUrl: string;
  backImageUrl: string | null;
  garmentIds: string[];
  createdAt: string;
  /** Món tạm từ bài KOC dùng khi tạo ảnh (không nằm trong tủ đồ). Máy chủ cũ không gửi. */
  kocItems?: OutfitKocItem[];
  /** Bài KOC nguồn cảm hứng; null/thiếu khi không phối lại. */
  inspiration?: OutfitInspiration | null;
};

/** `creator`: KOL/KOC hoặc admin. `koc`: đúng tài khoản KOC — không kết bạn, không xin ý kiến. */
export type SocialPerson = { id: string; username: string; name: string; avatar: string; creator?: boolean; koc?: boolean };
export type SocialSnapshot = {
  me: SocialPerson & {
    inviteCode: string;
    birthDate: string | null;
    invitePolicy: 'everyone' | 'known' | 'code';
    defaultVisibility: 'private' | 'friends';
    /** Ai xem được trang cá nhân. Máy chủ chưa chạy migration 014 không gửi trường này. */
    profileVisibility?: 'everyone' | 'friends' | 'private';
  };
  friends: SocialPerson[];
  incoming: { id: string; from: SocialPerson; createdAt: number }[];
  outgoing: { id: string; to: SocialPerson; createdAt: number }[];
  polls: SocialPoll[];
  blocked: SocialPerson[];
  notifications: SocialNotification[];
  groups?: SocialGroup[];
  policies?: OutfitPolicy[];
  creators?: SocialCreator[];
  /** Bài của KOL/KOC tôi theo dõi, và bài của chính tôi nếu tôi là KOL/KOC. */
  creatorFeed?: SocialPost[];
  /** Bài của người dùng thường (bạn bè và chính tôi) mà tôi được xem. */
  posts?: SocialPost[];
  followingIds?: string[];
  /** Tổng số người đang theo dõi tôi (chỉ KOL/KOC mới có). Không có danh sách người theo dõi. */
  followerCount?: number;
  /** KOL/KOC tôi đang theo dõi. */
  following?: SocialPerson[];
  /** Giờ máy chủ (ms) lúc tạo phản hồi, để không phụ thuộc đồng hồ máy khi tính hạn bình chọn. */
  serverTime?: number;
};

/** Một liên kết bình chọn A/B cho khách (khớp /api/shared-polls). `totals` chỉ chủ liên kết thấy. */
export type SharedPollLink = { slug: string; expires: number; totals?: { A: number; B: number } };

/** `followerCount` chỉ có khi `person` là chính tôi; không lộ số người theo dõi của người khác. */
export type SocialCreator = { person: SocialPerson; following: boolean; followerCount?: number };
export type SocialPost = {
  id: string;
  owner: SocialPerson;
  caption: string;
  imageUrls: string[];
  visibility: 'private' | 'friends' | 'groups' | 'public';
  createdAt: number;
  creator: boolean;
};
export type SocialProfileView = {
  person: SocialPerson;
  outfits: SharedOutfit[];
  posts?: SocialPost[];
  /** Chỉ có khi người xem là chủ hồ sơ. */
  followerCount?: number;
  followingCount?: number;
  following?: boolean;
  friend?: boolean;
  /** Bình chọn của chủ hồ sơ mà mình được phép thấy. */
  polls?: SocialPoll[];
  /** Chủ hồ sơ giới hạn người xem: chỉ có tên và ảnh đại diện. */
  locked?: boolean;
};

/** Khớp GET /api/auth/me (vai trò lấy từ bảng profiles). */
export type AccountRole = 'user' | 'koc' | 'moderator' | 'admin';
export type AuthMe = { user: { id: string; role: AccountRole } };

/**
 * Thông báo duyệt bài/sản phẩm cho KOC (khớp ReviewNotificationKind ở server/social/types.ts).
 * 'koc-post-report-hidden': bài tạm ẩn vì nhiều người báo sai sản phẩm, đang chờ duyệt lại.
 */
export type ReviewNotificationKind = 'koc-post-approved' | 'koc-post-rejected' | 'product-approved' | 'product-rejected' | 'koc-post-report-hidden';
export type SocialNotification = { id: string; kind?: 'request' | 'poll' | 'result' | ReviewNotificationKind; targetId?: string; text: string; read: boolean; createdAt: number };

export type OutfitVisibility = 'private' | 'friends' | 'groups';
export type SocialGroup = { id: string; name: string; ownerId: string };
export type OutfitPolicy = { outfitId: string; visibility: OutfitVisibility; groupIds: string[] };

export type PlanEntitlements = {
  imageCredits: number;
  wardrobeItems: number;
  savedOutfits: number;
  selectedGarments: number;
  /** Lượt thử trực tiếp bằng camera trong mỗi chu kỳ tính lượt; 0 = gói không có. */
  livePreviewSessions: number;
  livePreviewSeconds: number;
  /** Gói được chọn chế độ Nhanh. */
  livePreviewFastMode: boolean;
  /** Số món tối đa AI tách từ một ảnh bộ đồ; 0 = gói không có. Máy chủ cũ chưa gửi trường này. */
  extractItemsPerPhoto?: number;
};

export type Plan = {
  id: 'free' | 'plus' | 'pro' | 'max';
  name: string;
  description: string;
  monthlyPriceVnd: number;
  recommended: boolean;
  entitlements: PlanEntitlements;
  highlights: string[];
};

export type PlanSnapshot = {
  plans: Plan[];
  current: {
    planId: 'free' | 'plus' | 'pro' | 'max';
    planName: string;
    unlimited: boolean;
    entitlements: PlanEntitlements;
  };
};

export type LivePreviewSpeed = 'standard' | 'fast';

export type LivePreviewStatus = {
  enabled: boolean;
  included: boolean;
  unlimited: boolean;
  sessionSeconds: number;
  fastModeIncluded: boolean;
  fastCost: number;
  limit: number;
  used: number;
  remaining: number | null;
  windowDays: number;
  nextResetAt: string | null;
};

export type LivePreviewStartResponse = {
  session: { id: string; model: string; speed: LivePreviewSpeed; seconds: number; tokenWindowEndsAt: string };
  reference: { prompt: string; imageBase64: string | null; mimeType: string | null };
  status: LivePreviewStatus;
};

export type LivePreviewToken = { apiKey: string; expiresAt: string; model: string; seconds: number };

export type GarmentColorItem = { id: string; hex: string | null; name: string | null };

export type SharedOutfit = {
  id: string;
  frontImageUrl: string;
  backImageUrl: string | null;
  official: boolean;
  /** Có khi chủ bộ đồ bật "Ghi nguồn cảm hứng" và bài KOC còn đăng (khớp server/social/types.ts). */
  inspiration?: { postId: string; koc: { id: string; name: string; username: string } };
};
export type SocialPoll = {
  id: string;
  owner: SocialPerson;
  title: string;
  createdAt: number;
  expiresAt: number;
  closed: boolean;
  outfits: SharedOutfit[];
  recipients: SocialPerson[];
  /** Chỉ có khi người xem là chủ bình chọn, đã bình chọn, hoặc bình chọn đã kết thúc. */
  votes: { user: SocialPerson; outfitId: string }[];
  myVote: string | null;
  winnerId: string | null;
  /** Quyền riêng tư của bình chọn, chỉ chủ bình chọn nhận (server cũ không gửi). 'public' chỉ còn ở bình chọn cũ. */
  audience?: 'public' | 'friends' | 'friends_except' | 'specific';
};

/** Khớp API /api/outfit-recommendations (server/recommendations/router.ts). */
export type OutfitSuggestionSlots = {
  tops?: Garment;
  bottoms?: Garment;
  onepiece?: Garment;
  outerwear?: Garment;
  shoes?: Garment;
  accessories: Garment[];
};

export type OutfitSuggestion = {
  id: string;
  score: number;
  tier: 'excellent' | 'good' | 'acceptable';
  parts: { weather: number; proportion: number; color: number; preference: number };
  isOriginalSet: boolean;
  tags: string[];
  explanation: string;
  slots: OutfitSuggestionSlots;
};

export type ClosetGap = { slot: 'tops' | 'bottoms' | 'shoes'; message: string };

export type RecommendationResponse = { outfits: OutfitSuggestion[]; gaps: ClosetGap[]; missingShoes: boolean; analysisConsent?: boolean | null };

/** Hồ sơ gu phối đồ (khớp /api/style-profile). */
export type StyleProfile = {
  favoriteStyles: string[];
  favoriteColors: string[];
  bannedStyles: string[];
  bannedColors: string[];
  comfortPriority: 1 | 2 | 3 | 4 | 5;
};

/* ---------- Bài KOC: bảng tin "Cảm hứng", lưu bài, muốn mua, báo sản phẩm, phối lại (khớp server/koc/types.ts) ---------- */

export type KocMatchLevel = 'exact' | 'similar';

/** Thẻ phong cách và dịp của bài KOC (khớp KOC_STYLE_TAGS, KOC_OCCASION_TAGS ở server). */
export const KOC_STYLE_TAGS = [
  { id: 'toi-gian', label: t('Tối giản') },
  { id: 'duong-pho', label: t('Đường phố') },
  { id: 'cong-so', label: t('Công sở') },
  { id: 'thanh-lich', label: t('Thanh lịch') },
  { id: 'the-thao', label: t('Thể thao') },
  { id: 'vintage', label: 'Vintage' },
  { id: 'nu-tinh', label: t('Nữ tính') },
  { id: 'ca-tinh', label: t('Cá tính') },
] as const;

export const KOC_OCCASION_TAGS = [
  { id: 'di-lam', label: t('Đi làm') },
  { id: 'di-choi', label: t('Đi chơi') },
  { id: 'hen-ho', label: t('Hẹn hò') },
  { id: 'du-tiec', label: t('Dự tiệc') },
  { id: 'du-lich', label: t('Du lịch') },
  { id: 'o-nha', label: t('Ở nhà') },
  { id: 'the-thao', label: t('Tập luyện') },
] as const;

/** Lý do báo "sản phẩm không đúng" (khớp KOC_REPORT_REASONS ở server). */
export const KOC_REPORT_REASONS = [
  { id: 'wrong-color', label: t('Sai màu') },
  { id: 'wrong-style', label: t('Sai kiểu dáng') },
  { id: 'wrong-material', label: t('Sai chất liệu') },
  { id: 'wrong-brand', label: t('Sai thương hiệu') },
  { id: 'other', label: t('Lý do khác') },
] as const;
export type KocReportReason = (typeof KOC_REPORT_REASONS)[number]['id'];
export const KOC_REPORT_NOTE_LIMIT = 300;

/** Chủ bài như người xem thấy (không có email, không có số người theo dõi). */
export type KocFeedOwner = { id: string; name: string; username: string; avatar: string };

/** Sản phẩm của một món, chỉ có khi đang bán. `buyUrl` là '/go/<id>' (ghép với apiBaseUrl khi mở). */
export type KocFeedProduct = {
  id: string;
  title: string;
  priceVnd: number | null;
  imageUrl: string | null;
  buyUrl: string;
  wishlisted: boolean;
};

/** `product` null khi món chưa gắn sản phẩm hoặc sản phẩm không còn bán. */
export type KocFeedItem = {
  position: number;
  imageIndex: number;
  label: string;
  category: GarmentCategory | null;
  matchLevel: KocMatchLevel;
  product: KocFeedProduct | null;
  /** Tôi đã báo món này (mỗi người chỉ báo một lần mỗi món). */
  reportedByMe: boolean;
};

/** Thẻ bài trên bảng tin "Cảm hứng". `hasCommission`: hiện nhãn "Có hoa hồng". */
export type KocFeedCard = {
  id: string;
  owner: KocFeedOwner;
  title: string;
  coverUrl: string;
  imageCount: number;
  itemCount: number;
  hasCommission: boolean;
  styleTags: string[];
  occasionTags: string[];
  publishedAt: string;
  saved: boolean;
};

/** Chi tiết bài (GET /api/koc-feed/posts/:id). `isOwner`: ẩn nút báo và lưu. */
export type KocFeedPost = KocFeedCard & {
  caption: string;
  imageUrls: string[];
  affiliateDisclosed: boolean;
  items: KocFeedItem[];
  isOwner: boolean;
};

/** GET /api/koc-feed/inspiration. Gửi lại `nextCursor` nguyên văn để lấy trang sau; null = hết. */
export type KocFeedPage = { items: KocFeedCard[]; nextCursor: string | null };

export type KocReportInput = { reason: KocReportReason; note?: string };
/** `hidden`: lần báo này làm bài tạm ẩn. */
export type KocReportResult = { reported: true; hidden: boolean };

/** Một sản phẩm trong "Muốn mua" (GET /api/koc-feed/wishlist). `available`: còn bán. */
export type WishlistItem = {
  productId: string;
  title: string;
  priceVnd: number | null;
  imageUrl: string | null;
  buyUrl: string;
  available: boolean;
  sourcePostId: string | null;
  addedAt: string;
};

/** Món chọn từ bài KOC gửi kèm yêu cầu tạo ảnh (cùng một bài). */
export type KocRemixRef = { postId: string; position: number };

/** Món KOC lưu kèm bộ đồ. */
export type OutfitKocItem = {
  postId: string;
  position: number;
  productId: string;
  label: string;
  title: string;
  imageUrl: string | null;
  category: GarmentCategory | null;
};

/** Nguồn cảm hứng của bộ đồ (chỉ chủ bộ đồ thấy). `credit`: có ghi tên KOC khi chia sẻ; `published`: bài còn đăng. */
export type OutfitInspiration = { postId: string; kocName: string | null; credit: boolean; published: boolean };
