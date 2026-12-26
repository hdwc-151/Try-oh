/** Bộ người dùng lưu từ thẻ gợi ý phối đồ (chỉ id món, không có ảnh AI). */
export type SavedLookRecord = {
  id: string
  garmentIds: string[]
  createdAt: string
}

/** Bộ đã mặc trong một ngày (YYYY-MM-DD theo giờ của client). */
export type WornDayRecord = {
  date: string
  garmentIds: string[]
  updatedAt: string
}

export const MAX_SAVED_LOOKS = 8
export const MIN_LOOK_ITEMS = 2
export const MAX_LOOK_ITEMS = 8
/** Lịch sử đã mặc chỉ giữ chừng này ngày; gợi ý chỉ né những món mặc vài ngày gần đây. */
export const WORN_LOG_DAYS = 7

/** Khoá so trùng: cùng tập món (không kể thứ tự) là cùng một bộ. */
export const lookKey = (garmentIds: string[]): string => [...new Set(garmentIds)].sort().join('|')

/**
 * Thời điểm lưu mới nhất, luôn sau bộ mới nhất hiện có để thứ tự "mới nhất trước"
 * không bị hoà khi lưu hai lần trong cùng một mili giây.
 */
export const nextLookTimestamp = (newestCreatedAt: string | undefined, now = Date.now()): string => {
  const newest = newestCreatedAt ? Date.parse(newestCreatedAt) : Number.NaN
  return new Date(Number.isFinite(newest) ? Math.max(now, newest + 1) : now).toISOString()
}

/**
 * Thời điểm ghi cho một lần lưu. Lưu bình thường (không có `savedAt`): mới nhất, xem nextLookTimestamp.
 * Bộ cũ chuyển từ máy lên tài khoản gửi kèm `savedAt` (lúc lưu thật trên máy): giữ đúng tuổi đó, để khi
 * danh sách đầy thì chính bộ cũ bị bỏ chứ không đẩy các bộ mới hơn trên tài khoản ra ngoài.
 * Không lùi thời điểm của bộ đã có; `savedAt` ở tương lai (đồng hồ máy lệch) thì coi như lưu bình thường.
 */
export const lookTimestamp = (
  { newest, existing, savedAt }: { newest?: string | undefined; existing?: string | undefined; savedAt?: string | undefined },
  now = Date.now(),
): string => {
  const backdated = savedAt ? Date.parse(savedAt) : Number.NaN
  if (!Number.isFinite(backdated) || backdated >= now) return nextLookTimestamp(newest, now)
  const kept = existing ? Date.parse(existing) : Number.NaN
  return new Date(Number.isFinite(kept) ? Math.max(kept, backdated) : backdated).toISOString()
}

const DAY_MS = 86_400_000

/** Ngày UTC dạng YYYY-MM-DD, lệch `offsetDays` ngày so với `now`. */
export const utcDate = (offsetDays = 0, now = Date.now()): string =>
  new Date(now + offsetDays * DAY_MS).toISOString().slice(0, 10)
