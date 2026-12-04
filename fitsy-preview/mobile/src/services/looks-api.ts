import { ApiError, apiRequest } from '@/services/api-client';
import {
  clearLocalSavedLooks,
  clearLocalWornLog,
  localDate,
  readLocalSavedLooks,
  readLocalWornLog,
} from '@/services/device-store';

/**
 * Bộ đã lưu từ thẻ gợi ý và lịch sử "Mặc hôm nay", lưu theo tài khoản trên máy chủ
 * (cài lại app hay đổi máy không mất). Chỉ chứa id món; món đã xoá khỏi tủ thì client tự lọc bỏ.
 */
export type SavedLook = { id: string; garmentIds: string[]; createdAt: string };
/** Bộ đã mặc trong một ngày (YYYY-MM-DD theo giờ Việt Nam, xem `localDate`). */
export type WornDay = { date: string; garmentIds: string[] };

export const MAX_SAVED_LOOKS = 8;
export const MIN_LOOK_ITEMS = 2;
export const MAX_LOOK_ITEMS = 8;
/** Máy chủ chỉ giữ lịch sử đã mặc chừng này ngày. */
const WORN_LOG_DAYS = 7;
const DAY_MS = 86_400_000;

export const savedLooksQueryKey = ['saved-looks'] as const;
export const wornLogQueryKey = ['worn-log'] as const;

/** Id tạm của bộ vừa bấm lưu, trước khi máy chủ trả id thật. */
const PENDING_PREFIX = 'pending:';

type ItemsResponse<T> = { items: T[] };

const jsonBody = (body: unknown) => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export async function fetchSavedLooks(signal?: AbortSignal): Promise<SavedLook[]> {
  return (await apiRequest<ItemsResponse<SavedLook>>('/api/saved-looks', { signal })).items;
}

/**
 * Lưu một bộ; máy chủ gộp bộ cùng tập món và chỉ giữ MAX_SAVED_LOOKS bộ mới nhất.
 * `savedAt` (ISO) chỉ dùng khi chuyển bộ cũ từ máy lên: máy chủ ghi đúng lúc lưu thật thay vì "vừa lưu".
 */
export async function addSavedLook(garmentIds: string[], savedAt?: string): Promise<SavedLook[]> {
  const body = savedAt === undefined ? { garmentIds } : { garmentIds, savedAt };
  return (await apiRequest<ItemsResponse<SavedLook>>('/api/saved-looks', { method: 'POST', ...jsonBody(body) })).items;
}

/** Bỏ lưu một bộ. Bộ đã không còn trên máy chủ (đã xoá ở máy khác) cũng coi là xong. */
export async function deleteSavedLook(look: SavedLook): Promise<SavedLook[]> {
  let id = look.id;
  if (id.startsWith(PENDING_PREFIX)) {
    // Bấm bỏ lưu ngay sau khi lưu: tìm id thật của bộ đó theo tập món.
    const current = await fetchSavedLooks();
    const match = current.find((item) => lookKey(item.garmentIds) === lookKey(look.garmentIds));
    if (!match) return current;
    id = match.id;
  }
  try {
    return (await apiRequest<ItemsResponse<SavedLook>>('/api/saved-looks/' + encodeURIComponent(id), { method: 'DELETE' })).items;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return fetchSavedLooks();
    throw error;
  }
}

export async function fetchWornLog(signal?: AbortSignal): Promise<WornDay[]> {
  return (await apiRequest<ItemsResponse<WornDay>>('/api/worn-log', { signal })).items;
}

/** Ghi bộ đã mặc của một ngày (ghi đè nếu ngày đó đã ghi). */
export async function setWornDay(date: string, garmentIds: string[]): Promise<WornDay[]> {
  return (await apiRequest<ItemsResponse<WornDay>>('/api/worn-log/' + date, { method: 'PUT', ...jsonBody({ garmentIds }) })).items;
}

export async function clearWornDay(date: string): Promise<WornDay[]> {
  return (await apiRequest<ItemsResponse<WornDay>>('/api/worn-log/' + date, { method: 'DELETE' })).items;
}

/* ---------- Hàm thuần cho cập nhật lạc quan và bộ máy gợi ý ---------- */

/** Khoá so trùng: cùng tập món (không kể thứ tự) là cùng một bộ. */
export function lookKey(garmentIds: string[]) {
  return Array.from(new Set(garmentIds)).sort().join('|');
}

/** Danh sách sau khi lưu `garmentIds`: cùng tập món thì đưa lên đầu, đầy thì bỏ bộ cũ nhất. */
export function withSavedLook(looks: SavedLook[], garmentIds: string[]): SavedLook[] {
  const ids = Array.from(new Set(garmentIds));
  const key = lookKey(ids);
  const existing = looks.find((look) => lookKey(look.garmentIds) === key);
  const rest = looks.filter((look) => look !== existing);
  return [{ id: existing?.id ?? PENDING_PREFIX + key, garmentIds: ids, createdAt: new Date().toISOString() }, ...rest]
    .slice(0, MAX_SAVED_LOOKS);
}

export function withoutSavedLook(looks: SavedLook[], look: SavedLook): SavedLook[] {
  return looks.filter((item) => item.id !== look.id);
}

/** Lịch sử sau khi ghi (hoặc bỏ, khi `garmentIds` là null) bộ đã mặc của `date`; mới nhất trước. */
export function withWornDay(log: WornDay[], date: string, garmentIds: string[] | null): WornDay[] {
  const rest = log.filter((entry) => entry.date !== date);
  if (!garmentIds) return rest;
  return [{ date, garmentIds: Array.from(new Set(garmentIds)) }, ...rest].sort((a, b) => b.date.localeCompare(a.date));
}

/** Id các món đã mặc trong `days` ngày trước (không tính hôm nay), để gợi ý bớt lặp lại. */
export function recentlyWornIds(log: WornDay[], days = 3): string[] {
  const today = localDate();
  const since = localDate(new Date(Date.now() - days * DAY_MS));
  return Array.from(new Set(log.filter((entry) => entry.date < today && entry.date >= since).flatMap((entry) => entry.garmentIds)));
}

/* ---------- Chuyển dữ liệu cũ (chỉ lưu trên máy) lên tài khoản, một lần ---------- */

/** Máy chủ từ chối hẳn mục này (dữ liệu cũ không hợp lệ): bỏ qua mục đó thay vì thử lại mãi. */
const isRejected = (error: unknown) => error instanceof ApiError && (error.status === 400 || error.status === 422);

type MigrationProgress = { uploaded: boolean };

/** Giới hạn của Date trong JS (ms). */
const MAX_DATE_MS = 8.64e15;
/** Lúc lưu trên máy (ms) → ISO cho máy chủ; số hỏng hay thiếu (0) thì coi như rất cũ. */
const toSavedAtIso = (ms: number) => new Date(Number.isFinite(ms) && ms >= 0 && ms <= MAX_DATE_MS ? ms : 0).toISOString();

async function uploadLocalLooks(current: { looks: SavedLook[]; log: WornDay[] }, progress: MigrationProgress) {
  const [looks, log] = await Promise.all([readLocalSavedLooks(), readLocalWornLog()]);

  if (looks.length > 0) {
    // Chỉ lấp chỗ còn trống trên tài khoản, không bao giờ đẩy bộ đang có ra (máy khác đã chuyển lên,
    // hoặc đã lưu thêm sau lần chuyển dở): tài khoản đầy thì bỏ bản trên máy. Ưu tiên bộ mới nhất
    // trên máy; mỗi bộ gửi kèm lúc lưu thật để máy chủ xếp đúng chỗ, và nếu vẫn tràn (vừa lưu ở máy
    // khác) thì chính bộ cũ này bị bỏ chứ không phải bộ mới hơn.
    const known = new Set(current.looks.map((look) => lookKey(look.garmentIds)));
    let accountCount = current.looks.length;
    for (const look of [...looks].sort((a, b) => b.savedAt - a.savedAt)) {
      if (accountCount >= MAX_SAVED_LOOKS) break;
      const ids = Array.from(new Set(look.ids));
      const key = lookKey(ids);
      if (ids.length < MIN_LOOK_ITEMS || ids.length > MAX_LOOK_ITEMS || known.has(key)) continue;
      known.add(key);
      try {
        accountCount = (await addSavedLook(ids, toSavedAtIso(look.savedAt))).length;
        progress.uploaded = true;
      } catch (error) {
        // Mạng hoặc máy chủ lỗi: dừng, giữ dữ liệu trên máy để lần mở app sau thử lại.
        if (!isRejected(error)) throw error;
      }
    }
    await clearLocalSavedLooks();
  }

  if (log.length > 0) {
    const today = localDate();
    const since = localDate(new Date(Date.now() - WORN_LOG_DAYS * DAY_MS));
    // Ngày đã có trên tài khoản (ghi từ máy khác) thì giữ bản trên tài khoản.
    const known = new Set(current.log.map((entry) => entry.date));
    for (const entry of log) {
      const ids = Array.from(new Set(entry.ids)).slice(0, MAX_LOOK_ITEMS);
      if (ids.length === 0 || entry.date < since || entry.date > today || known.has(entry.date)) continue;
      try {
        await setWornDay(entry.date, ids);
        known.add(entry.date);
        progress.uploaded = true;
      } catch (error) {
        if (!isRejected(error)) throw error;
      }
    }
    await clearLocalWornLog();
  }
}

let migration: Promise<boolean> | null = null;

/**
 * Gọi sau khi đã tải được bộ đã lưu và lịch sử từ máy chủ. Chạy tối đa một lần mỗi lần mở app;
 * lỗi mạng thì giữ nguyên dữ liệu trên máy để lần mở sau thử lại. Không bao giờ ném lỗi.
 * Trả true nếu đã tải lên ít nhất một mục (khi đó nên tải lại hai danh sách).
 */
export function migrateLocalLooks(current: { looks: SavedLook[]; log: WornDay[] }): Promise<boolean> {
  if (!migration) {
    const progress: MigrationProgress = { uploaded: false };
    migration = uploadLocalLooks(current, progress).then(
      () => progress.uploaded,
      (error: unknown) => {
        if (__DEV__) console.warn('Chưa chuyển được bộ đã lưu trên máy lên tài khoản:', error);
        // Có thể đã tải lên được một phần trước khi lỗi.
        return progress.uploaded;
      },
    );
  }
  return migration;
}
