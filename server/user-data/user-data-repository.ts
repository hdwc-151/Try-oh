import type { SharedPollStore } from '../social/shared-poll-store.js'
import type { PersonImageHistoryRecord, PersonImageRecord } from './person-image.js'
import type { OutfitInspirationSource, SavedOutfitRecord } from './saved-outfit.js'
import type { SavedLookRecord, WornDayRecord } from './saved-look.js'
import type { FeedbackEventRecord } from './outfit-feedback.js'
import type { StyleProfile } from '../recommendations/types.js'
import type { TryOnResultRecord } from './try-on-result.js'
import type { MaybePromise } from '../storage/maybe-promise.js'
import type { ListOptions } from '../http/pagination.js'

/** Kết quả thiết lập ban đầu: hoàn tất hoặc bỏ qua. */
export const ONBOARDING_STATUSES = ['completed', 'skipped'] as const
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number]

export type DeletedUserData = {
  personImageKey: string | null
  resultImageKeys: string[]
  /** Ảnh toàn thân cũ và ảnh kết quả đã chụp lại trong lịch sử. */
  historyImageKeys: string[]
}

export const MAX_IMPRESSIONS_PER_USER = 500
export type RecommendationImpression = { vibe: string; shown: number; outfitIds: string[] | null; excluded: number }

export interface UserDataRepository {
  readonly publicPolls: SharedPollStore
  getPersonImage(userId: string): MaybePromise<PersonImageRecord | null>
  /**
   * Đặt ảnh toàn thân mới làm ảnh đang dùng. Kết quả thử đồ của ảnh cũ được chụp lại vào
   * lịch sử của ảnh cũ (không xoá), ô kết quả hiện tại trống. Lịch sử chỉ giữ
   * MAX_PERSON_IMAGE_HISTORY ảnh; trả về khoá ảnh của các mục bị bỏ ra.
   */
  upsertPersonImage(userId: string, record: PersonImageRecord): MaybePromise<string[]>
  /** Thêm cảnh báo cho ảnh toàn thân (ảnh đang dùng và mục lịch sử của nó). */
  addPersonImageWarning(userId: string, imageKey: string, warning: string): MaybePromise<void>
  /** Xoá ảnh đang dùng (và mục lịch sử của nó). Trả về khoá ảnh đã xoá. */
  deletePersonImage(userId: string): MaybePromise<string | null>
  /** Ảnh đang dùng trước, sau đó ảnh dùng gần nhất trước. */
  listPersonImageHistory(userId: string): MaybePromise<PersonImageHistoryRecord[]>
  /**
   * Chọn lại một ảnh trong lịch sử: chụp kết quả của ảnh đang dùng vào lịch sử của nó,
   * rồi đưa ảnh được chọn và kết quả đã lưu của nó về làm hiện tại. null nếu không có.
   */
  activatePersonImage(userId: string, historyId: string): MaybePromise<PersonImageRecord | null>
  /** Xoá một mục lịch sử (kể cả ảnh đang dùng). null nếu không có; ngược lại là các khoá ảnh mục đó giữ. */
  deletePersonImageHistory(userId: string, historyId: string): MaybePromise<string[] | null>
  listTryOnResults(userId: string): MaybePromise<TryOnResultRecord[]>
  upsertTryOnResult(userId: string, record: TryOnResultRecord): MaybePromise<void>
  deleteTryOnResult(userId: string, angle: TryOnResultRecord['angle']): MaybePromise<string | null>
  listSavedOutfits(userId: string, options?: ListOptions): MaybePromise<SavedOutfitRecord[]>
  renameOutfit(userId: string, id: string, title: string, onlyIfUnset?: boolean): MaybePromise<boolean>
  countSavedOutfits(userId: string): MaybePromise<number>
  findPendingOutfit(userId: string, frontImageUrl: string): MaybePromise<SavedOutfitRecord | null>
  saveOutfit(userId: string, record: SavedOutfitRecord): MaybePromise<void>
  saveOutfitIfBelowLimit(userId: string, record: SavedOutfitRecord, maxItems: number): MaybePromise<boolean>
  deleteSavedOutfit(userId: string, id: string): MaybePromise<SavedOutfitRecord | null>
  /** Bật/tắt ghi tên KOC khi chia sẻ. false nếu không có bộ đồ hoặc bộ đồ không có bài nguồn. */
  setInspirationCredit(userId: string, id: string, credit: boolean): MaybePromise<boolean>
  /** Chủ bài, tên và trạng thái đăng của các bài KOC nguồn (id không còn thì bỏ qua). */
  inspirationSources(postIds: string[]): MaybePromise<Record<string, OutfitInspirationSource>>
  /** Khoá ảnh còn nằm trong Outfit hoặc trong lịch sử ảnh toàn thân của người này. */
  isImageKeySaved(userId: string, key: string): MaybePromise<boolean>
  /** Bộ đã lưu từ thẻ gợi ý, mới nhất trước. */
  listSavedLooks(userId: string): MaybePromise<SavedLookRecord[]>
  /**
   * Lưu một bộ. Đã có bộ cùng tập món thì chỉ đưa bộ đó lên mới nhất, không tạo bản trùng;
   * sau đó chỉ giữ `maxItems` bộ mới nhất. Trả danh sách sau khi lưu.
   * `savedAt` (ISO, đã kiểm tra): bộ cũ chuyển từ máy lên, ghi đúng lúc lưu thật thay vì "vừa lưu"
   * (xem lookTimestamp), nên không đẩy bộ mới hơn ra khỏi danh sách.
   */
  addSavedLook(userId: string, garmentIds: string[], maxItems: number, savedAt?: string): MaybePromise<SavedLookRecord[]>
  deleteSavedLook(userId: string, id: string): MaybePromise<boolean>
  /** Các ngày đã mặc từ `sinceDate` (YYYY-MM-DD, tính cả ngày đó), mới nhất trước. */
  listWornLog(userId: string, sinceDate: string): MaybePromise<WornDayRecord[]>
  /** Ghi đè bộ đã mặc của một ngày; đồng thời bỏ các ngày trước `keepSince`. */
  setWornDay(userId: string, date: string, garmentIds: string[], keepSince: string): MaybePromise<void>
  clearWornDay(userId: string, date: string): MaybePromise<boolean>
  /** Ghi một tín hiệu hành vi; bỏ sự kiện cũ hơn keepSince và giữ tối đa maxEvents mới nhất. */
  addFeedbackEvent(userId: string, event: Omit<FeedbackEventRecord, 'createdAt'>, keepSince: string, maxEvents: number): MaybePromise<void>
  listFeedbackSince(userId: string, since: string, limit: number): MaybePromise<FeedbackEventRecord[]>
  /**
   * Ghi một lượt gợi ý đã hiển thị (đo tỉ lệ chọn). `outfitIds` null khi chưa cho phép phân tích tủ đồ.
   * Bỏ các lượt cũ hơn keepSince và giữ tối đa MAX_IMPRESSIONS_PER_USER lượt mới nhất.
   */
  addRecommendationImpression(userId: string, impression: RecommendationImpression, keepSince: string): MaybePromise<void>
  /** Hồ sơ gu phối đồ; null khi người dùng chưa lưu lần nào. */
  getStyleProfile(userId: string): MaybePromise<StyleProfile | null>
  saveStyleProfile(userId: string, profile: StyleProfile): MaybePromise<StyleProfile>
  /** Cho phép phân tích tủ đồ (AI chấm thuộc tính, học gu từ hành vi); null khi chưa hỏi. */
  getWardrobeAnalysisConsent(userId: string): MaybePromise<boolean | null>
  /** Lưu lựa chọn; không cho phép thì xoá luôn tín hiệu hành vi đã ghi. */
  setWardrobeAnalysisConsent(userId: string, allowed: boolean): MaybePromise<boolean>
  /** Trạng thái thiết lập ban đầu; null khi chưa hoàn tất/bỏ qua lần nào. */
  getOnboardingStatus(userId: string): MaybePromise<OnboardingStatus | null>
  setOnboardingStatus(userId: string, status: OnboardingStatus): MaybePromise<OnboardingStatus>
  clearAllUserData(userId: string): MaybePromise<DeletedUserData>
  close(): MaybePromise<void>
}
