import { authStorage } from '@/services/auth-storage';
import { cacheStorage } from '@/services/cache-storage';
import type { RecommendationResponse } from '@/types/api';
import { parseWardrobePageSize, type WardrobePageSize } from '../../../src/shared/wardrobe/pagination';
import { isSampleLookId } from '../../../src/shared/sample-closet/catalog';
import { parsePendingGeneration, type PendingGeneration } from '../../../src/shared/pending-generation';
import { t } from '@/i18n';

/** Lưu nhỏ trên máy (SecureStore trên native, localStorage trên web). */

const outfitTitleKey = (id: string) => 'fitsy.outfit-title.' + id;
const pendingExtractKey = (userId: string) => 'fitsy.pending-extract.' + userId;
/** Quá thời gian này coi như lần tách đồ đã kết thúc (máy chủ đã xong hoặc đã hoàn lượt). */
const PENDING_EXTRACT_TTL_MS = 6 * 60_000;

export async function readOutfitTitles(ids: string[]): Promise<Record<string, string>> {
  const entries = await Promise.all(ids.map(async (id) => [id, await authStorage.getItem(outfitTitleKey(id)).catch(() => null)] as const));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry[1])));
}

export async function removeOutfitTitle(id: string) {
  await authStorage.removeItem(outfitTitleKey(id)).catch(() => undefined);
}

/** `kind`: luồng đang tách (tách nhiều món / một món mỗi ảnh), để hiện tiến trình đúng thẻ khi mở lại app. */
export type PendingExtract = { startedAt: number; baseTotal: number; kind?: 'outfit' | 'single' };

export async function readPendingExtract(userId: string): Promise<PendingExtract | null> {
  const key = pendingExtractKey(userId);
  const raw = await authStorage.getItem(key).catch(() => null);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PendingExtract;
    if (Date.now() - value.startedAt > PENDING_EXTRACT_TTL_MS) {
      await clearPendingExtract(userId);
      return null;
    }
    return value;
  } catch {
    await clearPendingExtract(userId);
    return null;
  }
}

export async function markPendingExtract(userId: string, baseTotal: number, kind: 'outfit' | 'single' = 'outfit') {
  await authStorage.setItem(pendingExtractKey(userId), JSON.stringify({ startedAt: Date.now(), baseTotal, kind } satisfies PendingExtract))
    .catch(() => undefined);
}

export async function clearPendingExtract(userId: string) {
  await authStorage.removeItem(pendingExtractKey(userId)).catch(() => undefined);
}

const pendingGenerationKey = (userId: string) => 'fitsy.pending-generation.' + userId;

export async function readPendingGeneration(userId: string): Promise<PendingGeneration | null> {
  return parsePendingGeneration(await authStorage.getItem(pendingGenerationKey(userId)).catch(() => null));
}

export async function writePendingGeneration(userId: string, value: PendingGeneration) {
  await authStorage.setItem(pendingGenerationKey(userId), JSON.stringify(value)).catch(() => undefined);
}

export async function clearPendingGeneration(userId: string) {
  await authStorage.removeItem(pendingGenerationKey(userId)).catch(() => undefined);
}

/** Món đang chọn ở phòng thử (đồ trong tủ và món từ bài KOC), nhớ theo tài khoản để mở lại app không mất. */
export type TryOnSelection = {
  garmentIds: string[];
  koc: { postId: string; positions: number[]; credit: boolean } | null;
  /** Bộ phối sẵn của Tủ đồ mẫu (mặc riêng, không kèm món khác). */
  look?: string | null;
};
const tryOnSelectionKey = (userId: string) => 'fitsy.try-on-selection.' + userId;

export async function readTryOnSelection(userId: string): Promise<TryOnSelection | null> {
  const raw = await authStorage.getItem(tryOnSelectionKey(userId)).catch(() => null);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TryOnSelection>;
    if (!Array.isArray(value.garmentIds)) return null;
    const garmentIds = value.garmentIds.filter((id): id is string => typeof id === 'string');
    const koc = value.koc && typeof value.koc.postId === 'string' && Array.isArray(value.koc.positions)
      ? { postId: value.koc.postId, positions: value.koc.positions.filter((p): p is number => Number.isInteger(p)), credit: value.koc.credit !== false }
      : null;
    const look = isSampleLookId(value.look) ? value.look : null;
    return garmentIds.length || koc?.positions.length || look ? { garmentIds, koc, look } : null;
  } catch {
    return null;
  }
}

export async function writeTryOnSelection(userId: string, value: TryOnSelection) {
  await authStorage.setItem(tryOnSelectionKey(userId), JSON.stringify(value)).catch(() => undefined);
}

export async function clearTryOnSelection(userId: string) {
  await authStorage.removeItem(tryOnSelectionKey(userId)).catch(() => undefined);
}

const WEATHER_CITY_KEY = 'fitsy.weather-city';

export async function readWeatherCity(): Promise<string | null> {
  return authStorage.getItem(WEATHER_CITY_KEY).catch(() => null);
}

export async function writeWeatherCity(id: string) {
  await authStorage.setItem(WEATHER_CITY_KEY, id).catch(() => undefined);
}

export async function clearWeatherCity() {
  await authStorage.removeItem(WEATHER_CITY_KEY).catch(() => undefined);
}

const WEATHER_PLACE_KEY = 'fitsy.weather-place';
export type SavedPlace = { name: string; latitude: number; longitude: number; savedAt: number };

/** Tên dự phòng khi không xác định được địa danh. Luôn lưu theo nguồn tiếng Việt, dịch lúc hiển thị. */
export const UNNAMED_PLACE = 'Vị trí của bạn';

/** Vị trí gần nhất đã lấy cho thẻ thời tiết (làm tròn ~1 km), để mở app không phải chờ GPS. */
export async function readWeatherPlace(): Promise<SavedPlace | null> {
  const raw = await authStorage.getItem(WEATHER_PLACE_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SavedPlace>;
    if (typeof value.latitude !== 'number' || typeof value.longitude !== 'number') return null;
    // Bản lưu cũ có thể đã chứa tên dự phòng dạng tiếng Việt đã dịch sẵn: coi như không có tên và dịch lại.
    const named = value.name && value.name !== UNNAMED_PLACE && value.name !== t(UNNAMED_PLACE) ? value.name : null;
    return { name: named ?? t(UNNAMED_PLACE), latitude: value.latitude, longitude: value.longitude, savedAt: value.savedAt ?? 0 };
  } catch { return null; }
}

export async function writeWeatherPlace(place: SavedPlace) {
  const name = place.name === t(UNNAMED_PLACE) ? UNNAMED_PLACE : place.name;
  await authStorage.setItem(WEATHER_PLACE_KEY, JSON.stringify({ ...place, name })).catch(() => undefined);
}

export async function clearWeatherPlace() {
  await authStorage.removeItem(WEATHER_PLACE_KEY).catch(() => undefined);
}

const WEATHER_LOCATION_ASKED_KEY = 'fitsy.weather-location-asked';

export async function readWeatherLocationAsked(): Promise<boolean> {
  const value = await authStorage.getItem(WEATHER_LOCATION_ASKED_KEY).catch(() => null);
  return value === 'true';
}

export async function writeWeatherLocationAsked(asked: boolean = true) {
  if (asked) {
    await authStorage.setItem(WEATHER_LOCATION_ASKED_KEY, 'true').catch(() => undefined);
  } else {
    await authStorage.removeItem(WEATHER_LOCATION_ASKED_KEY).catch(() => undefined);
  }
}

/** Ngày theo giờ Việt Nam ("2026-11-24"), để "hôm nay" khớp với người dùng chứ không theo giờ UTC. */
export function localDate(at: Date = new Date()) {
  return at.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
}

/*
 * ---------- Dữ liệu cũ của thẻ gợi ý phối đồ ----------
 * Bộ đã lưu và lịch sử "Mặc hôm nay" từng chỉ lưu trên máy này; nay lưu theo tài khoản
 * (services/looks-api). Các hàm dưới chỉ còn để đọc bản cũ, tải lên một lần rồi xoá.
 */

const WORN_LOG_KEY = 'fitsy.worn-log';
const SAVED_LOOKS_KEY = 'fitsy.saved-looks';

export type LocalWornEntry = { date: string; ids: string[] };
export type LocalSavedLook = { id: string; ids: string[]; savedAt: number };

const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

export async function readLocalWornLog(): Promise<LocalWornEntry[]> {
  const raw = await authStorage.getItem(WORN_LOG_KEY).catch(() => null);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value)
      ? value.filter((entry): entry is LocalWornEntry => typeof entry?.date === 'string' && isIdList(entry?.ids))
      : [];
  } catch {
    return [];
  }
}

export async function readLocalSavedLooks(): Promise<LocalSavedLook[]> {
  const raw = await authStorage.getItem(SAVED_LOOKS_KEY).catch(() => null);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value)
      ? value
        .filter((look): look is LocalSavedLook => typeof look?.id === 'string' && isIdList(look?.ids))
        .map((look) => ({ ...look, savedAt: typeof look.savedAt === 'number' ? look.savedAt : 0 }))
      : [];
  } catch {
    return [];
  }
}

export async function clearLocalWornLog() {
  await authStorage.removeItem(WORN_LOG_KEY).catch(() => undefined);
}

export async function clearLocalSavedLooks() {
  await authStorage.removeItem(SAVED_LOOKS_KEY).catch(() => undefined);
}

const WARDROBE_PAGE_SIZE_KEY = 'fitsy.wardrobe-page-size';

/** Số món mỗi trang của Tủ đồ người dùng đã chọn (10/20/50/Tất cả). */
export async function readWardrobePageSize(): Promise<WardrobePageSize> {
  return parseWardrobePageSize(await authStorage.getItem(WARDROBE_PAGE_SIZE_KEY).catch(() => null));
}

export async function writeWardrobePageSize(size: WardrobePageSize) {
  await authStorage.setItem(WARDROBE_PAGE_SIZE_KEY, String(size)).catch(() => undefined);
}

export async function clearWardrobePageSize() {
  await authStorage.removeItem(WARDROBE_PAGE_SIZE_KEY).catch(() => undefined);
}

const lastRecommendationsKey = (userId: string) => 'fitsy.last-recommendations.' + userId;

/**
 * Kết quả gợi ý thành công gần nhất của một tài khoản: hiện lại khi mất mạng hoặc máy chủ đang khởi động.
 * Chỉ dùng lại khi đúng tính chất đã xin.
 */
export async function readLastRecommendations(userId: string, vibe: string): Promise<RecommendationResponse | null> {
  const raw = await cacheStorage.getItem(lastRecommendationsKey(userId)).catch(() => null);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { vibe?: string; result?: RecommendationResponse };
    return value.vibe === vibe && Array.isArray(value.result?.outfits) ? value.result! : null;
  } catch {
    return null;
  }
}

export async function writeLastRecommendations(userId: string, vibe: string, value: RecommendationResponse) {
  await cacheStorage.setItem(lastRecommendationsKey(userId), JSON.stringify({ vibe, result: value })).catch(() => undefined);
  // Bản cũ từng nằm trong SecureStore (quá giới hạn dung lượng): dọn đi.
  await authStorage.removeItem(lastRecommendationsKey(userId)).catch(() => undefined);
}

/** Xoá kết quả gợi ý đã lưu của một tài khoản (khi đăng xuất). */
export async function clearLastRecommendations(userId: string) {
  await cacheStorage.removeItem(lastRecommendationsKey(userId)).catch(() => undefined);
  await authStorage.removeItem(lastRecommendationsKey(userId)).catch(() => undefined);
}
