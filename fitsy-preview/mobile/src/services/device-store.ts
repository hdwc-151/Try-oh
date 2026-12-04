import { authStorage } from '@/services/auth-storage';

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

export type PendingExtract = { startedAt: number; baseTotal: number };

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

export async function markPendingExtract(userId: string, baseTotal: number) {
  await authStorage.setItem(pendingExtractKey(userId), JSON.stringify({ startedAt: Date.now(), baseTotal } satisfies PendingExtract))
    .catch(() => undefined);
}

export async function clearPendingExtract(userId: string) {
  await authStorage.removeItem(pendingExtractKey(userId)).catch(() => undefined);
}

const WEATHER_CITY_KEY = 'fitsy.weather-city';

export async function readWeatherCity(): Promise<string | null> {
  return authStorage.getItem(WEATHER_CITY_KEY).catch(() => null);
}

export async function writeWeatherCity(id: string) {
  await authStorage.setItem(WEATHER_CITY_KEY, id).catch(() => undefined);
}

const WEATHER_PLACE_KEY = 'fitsy.weather-place';
export type SavedPlace = { name: string; latitude: number; longitude: number; savedAt: number };

/** Vị trí gần nhất đã lấy cho thẻ thời tiết (làm tròn ~1 km), để mở app không phải chờ GPS. */
export async function readWeatherPlace(): Promise<SavedPlace | null> {
  const raw = await authStorage.getItem(WEATHER_PLACE_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SavedPlace>;
    return typeof value.latitude === 'number' && typeof value.longitude === 'number'
      ? { name: value.name || 'Vị trí của bạn', latitude: value.latitude, longitude: value.longitude, savedAt: value.savedAt ?? 0 }
      : null;
  } catch { return null; }
}

export async function writeWeatherPlace(place: SavedPlace) {
  await authStorage.setItem(WEATHER_PLACE_KEY, JSON.stringify(place)).catch(() => undefined);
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
