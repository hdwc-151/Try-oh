import { useQuery } from '@tanstack/react-query';
import { analyzeClosetGaps, type ClosetGapInsight } from '../../../src/features/outfits/recommendation/closet-gap-analyzer';
import type { RecommendationWeatherInput } from '../../../src/features/outfits/recommendation/types';

import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { readLastRecommendations, writeLastRecommendations } from '@/services/device-store';
import type { WeatherNow } from '@/services/weather';
import type { ClosetGap, Garment, OutfitSuggestion, RecommendationResponse } from '@/types/api';
import { defaultVibe, localizeOutfitExplanation, outfitTitle, SCORE_TIER_LABELS, VIBE_OPTIONS, type Vibe } from '../../../src/shared/recommendation/vibes';
import type { WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';
import { appLanguage, t } from '@/i18n';

export type { ClosetGapInsight, RecommendationWeatherInput, Vibe };
export { VIBE_OPTIONS };

/** Bộ gợi ý từ máy chủ kèm tên ghép để hiển thị. */
export type RecommendedOutfit = OutfitSuggestion & { title: string; isFallback?: false };

export type SlotName = 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes';

/** Tính chất mặc định theo ngày: thứ 2 đến thứ 6 là Lịch sự, cuối tuần là Bình thường (giống web). */
export function getDefaultVibe(): Vibe {
  return defaultVibe(new Date());
}

/** Nhãn mức điểm của bộ luật (Xuất sắc / Tốt / Chấp nhận được), kèm điểm. */
export function outfitScoreLabel(outfit: RecommendedOutfit, language: WardrobeLanguage = appLanguage()): string {
  return SCORE_TIER_LABELS[language][outfit.tier] + ' · ' + outfit.score;
}

export const DEFAULT_WEATHER_INPUT: RecommendationWeatherInput = {
  temperatureC: 26,
  condition: 'sunny',
};

/**
 * Chuyển dữ liệu thời tiết mobile sang RecommendationWeatherInput của bộ máy:
 * - temperatureC: lấy theo cảm giác nóng nhất khi trời nóng/ấm (>= 26°C), lạnh nhất khi se lạnh (< 22°C),
 *   hoặc cảm giác hiện tại khi tiết trời dịu nhẹ.
 * - condition: 'rainy' khi đang mưa hoặc xác suất mưa >= 50%, 'cold' khi rét (< 18°C),
 *   còn lại là 'sunny' hoặc 'cloudy' theo mã thời tiết WMO.
 */
export function toWeatherInput(weather: WeatherNow): RecommendationWeatherInput {
  let temperatureC = weather.feelsLike;
  if (weather.feelsMax >= 26) {
    temperatureC = weather.feelsMax;
  } else if (weather.feelsMin < 22) {
    temperatureC = weather.feelsMin;
  }

  const isRainy = weather.raining || weather.rainChance >= 50;
  let condition: 'sunny' | 'cloudy' | 'rainy' | 'windy' | 'cold';
  if (isRainy) {
    condition = 'rainy';
  } else if (temperatureC < 18) {
    condition = 'cold';
  } else if (weather.code === 0) {
    condition = 'sunny';
  } else {
    condition = 'cloudy';
  }

  return {
    temperatureC: Math.round(temperatureC),
    condition,
  };
}

/**
 * Nối chi tiết thời tiết thực tế (cảm giác nhiệt độ, khả năng mưa) vào sau lời giải thích
 * của bộ máy để đạt tối đa 2 câu tổng cộng, tự nhiên và không lặp ý.
 */
function appendWeatherNuance(
  engineExplanation: string,
  weather: WeatherNow | null
): string {
  if (!weather) return engineExplanation;

  const max = Math.round(weather.feelsMax);
  const min = Math.round(weather.feelsMin);
  const hasRain = weather.raining || weather.rainChance >= 40;
  const isHot = max >= 32;
  const isCool = min < 22;

  let extraNote = '';
  if (hasRain) {
    extraNote = weather.raining
      ? t('Trời có mưa — nhớ mang theo áo mưa hoặc ô.')
      : t('Khả năng mưa {0}% — nên mang theo ô phòng hờ.', weather.rainChance);
  } else if (isHot && !engineExplanation.includes('nóng')) {
    extraNote = t('Nóng nhất cảm giác {0}°C, ưu tiên chất liệu thoáng mát.', max);
  } else if (isCool && !engineExplanation.includes('lạnh') && !engineExplanation.includes('ấm')) {
    extraNote = t('Sáng/tối có thể xuống {0}°C, chuẩn bị thêm lớp khoác nhẹ.', min);
  }

  if (!extraNote) return engineExplanation;

  const base = engineExplanation.trim().replace(/\.+$/, '');
  return `${base}. ${extraNote}`;
}

const toOutfit = (outfit: OutfitSuggestion, weather: WeatherNow | null): RecommendedOutfit => ({
  ...outfit,
  title: outfitTitle(outfit.slots),
  explanation: localizeOutfitExplanation(appendWeatherNuance(outfit.explanation, weather), appLanguage()),
});

/** Nằm dưới tiền tố 'garments': thêm/sửa/xoá đồ (invalidate ['garments']) tự làm mới gợi ý. */
export const recommendationsQueryKey = ['garments', 'recommendations'] as const;

export type RecommendResult = {
  outfits: RecommendedOutfit[];
  /** Khoảng trống tủ đồ (phân tích trên máy) khi tủ thiếu áo hoặc quần để ghép bộ. */
  gapInsights: ClosetGapInsight[];
  /** Ô máy chủ báo còn thiếu (áo/đồ một mảnh, quần/váy, giày), đọc trên toàn bộ tủ đồ. */
  gaps: ClosetGap[];
  /**
   * Tủ đủ áo và quần nhưng không bộ nào qua luật (tính chất, thời tiết, màu/kiểu đã cấm):
   * không được báo "tủ đồ chưa đủ món".
   */
  noMatch: boolean;
  missingShoes: boolean;
  /** Lựa chọn phân tích tủ đồ từ máy chủ; chỉ lấy từ kết quả mới (không phải bản đã lưu), undefined khi chưa biết. */
  analysisConsent: boolean | null | undefined;
  isLoading: boolean;
  /** Đang hiện kết quả đã lưu vì không tải được bản mới. */
  isStale: boolean;
  /** Không tải được và không có bản lưu nào để hiện. */
  isError: boolean;
  refetch: () => void;
};

/** Máy chủ nhận tối đa ngần này bộ đã bỏ qua; gửi những bộ gần nhất. */
const MAX_EXCLUDED_OUTFITS = 30;
const DEFAULT_LIMIT = 5;
/**
 * Chờ tối đa chừng này mỗi lượt (React Query thử lại một lần). Máy chủ chấm xong trong khoảng 10 giây
 * kể cả khi chờ phân tích tủ đồ; máy chủ đang ngủ thì lượt thử lại gặp máy chủ đã thức.
 */
const RECOMMENDATION_TIMEOUT_MS = 30_000;
/** Ô thiếu thì không ghép được bộ nào (thiếu giày vẫn gợi ý phần quần áo). */
const BLOCKING_GAP_SLOTS: readonly ClosetGap['slot'][] = ['tops', 'bottoms'];

type LoadOptions = { signal?: AbortSignal; timeoutMs?: number; excludeOutfitIds?: readonly string[]; limit?: number };

async function loadRecommendations(
  userId: string | null,
  vibe: Vibe,
  weatherInput: RecommendationWeatherInput,
  options: LoadOptions = {},
): Promise<{ data: RecommendationResponse; stale: boolean }> {
  const limit = options.limit ?? DEFAULT_LIMIT;
  // Chỉ lô đầu (đủ số bộ, chưa bỏ qua bộ nào) mới là "kết quả gần nhất" để hiện lại khi mất mạng.
  const primary = !options.excludeOutfitIds?.length && limit === DEFAULT_LIMIT;
  try {
    const excludeOutfitIds = options.excludeOutfitIds?.length ? { excludeOutfitIds: options.excludeOutfitIds.slice(-MAX_EXCLUDED_OUTFITS) } : {};
    const data = await apiRequest<RecommendationResponse>('/api/outfit-recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vibe, weather: weatherInput, limit, ...excludeOutfitIds }),
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? RECOMMENDATION_TIMEOUT_MS,
    });
    if (userId && primary) void writeLastRecommendations(userId, vibe, data);
    return { data, stale: false };
  } catch (error) {
    // Lượt bị huỷ (đổi tính chất, rời màn) không phải lỗi mạng: không hiện bản lưu.
    if (options.signal?.aborted) throw error;
    const cached = userId ? await readLastRecommendations(userId, vibe) : null;
    if (cached) return { data: cached, stale: true };
    throw error;
  }
}

/**
 * Gợi ý outfit do máy chủ chấm theo bộ luật (dùng chung với web). Client chỉ gửi tính chất và thời tiết.
 * Mất mạng hoặc máy chủ đang khởi động thì hiện kết quả thành công gần nhất của tài khoản (isStale).
 */
export function useOutfitRecommendations(
  garments: Garment[],
  vibe: Vibe,
  weather: WeatherNow | null,
  enabled = true,
  /** Bộ người dùng đã bỏ qua trong phiên ("Bộ khác"): máy chủ không gợi ý lại. */
  excludeOutfitIds: readonly string[] = [],
): RecommendResult {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const weatherInput = weather ? toWeatherInput(weather) : DEFAULT_WEATHER_INPUT;
  const query = useQuery({
    queryKey: [...recommendationsQueryKey, userId, vibe, weatherInput.temperatureC, weatherInput.condition, excludeOutfitIds.join(',')],
    queryFn: ({ signal }) => loadRecommendations(userId, vibe, weatherInput, { signal, excludeOutfitIds }),
    // Không giữ lô cũ trong lúc chờ lô mới: thẻ hiện trạng thái tải, không hiện lại bộ vừa bỏ qua
    // (bấm "Thử ngay" lúc đó sẽ áp dụng nhầm bộ cũ).
    enabled: enabled && Boolean(userId),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const outfits = (query.data?.data.outfits ?? []).map((outfit) => toOutfit(outfit, weather));
  const failed = query.isError && !query.data;
  const gaps = query.data?.data.gaps ?? [];
  const empty = outfits.length === 0 && Boolean(query.data);
  const blocked = gaps.some((gap) => BLOCKING_GAP_SLOTS.includes(gap.slot));
  return {
    outfits,
    gapInsights: empty && blocked ? analyzeClosetGaps(garments, weatherInput).filter((insight) => insight.type === 'missing_essential') : [],
    gaps,
    noMatch: empty && !blocked,
    missingShoes: query.data?.data.missingShoes ?? false,
    analysisConsent: query.data && !query.data.stale ? query.data.data.analysisConsent : undefined,
    isLoading: query.isPending && enabled,
    isStale: Boolean(query.data?.stale),
    isError: failed,
    refetch: () => { void query.refetch(); },
  };
}

/**
 * Lấy bộ gợi ý cho lắc máy: mặc định chỉ xin một bộ (máy chủ chỉ ghi nhận bộ thật sự hiện ra), bỏ các
 * bộ đã lắc ra trước đó. Chờ tối đa 15 giây để lắc máy không treo lâu.
 */
export async function fetchOutfitSuggestions(
  userId: string | null,
  vibe: Vibe,
  weather: WeatherNow | null,
  options: { limit?: number; excludeOutfitIds?: readonly string[] } = {},
): Promise<RecommendedOutfit[]> {
  // Mất mạng thì trả lô đã lưu gần nhất (nhiều bộ): màn tự bỏ các bộ đã lắc ra.
  const { data } = await loadRecommendations(userId, vibe, weather ? toWeatherInput(weather) : DEFAULT_WEATHER_INPUT, {
    timeoutMs: 15_000,
    limit: options.limit ?? 1,
    excludeOutfitIds: options.excludeOutfitIds,
  });
  return data.outfits.map((outfit) => toOutfit(outfit, weather));
}

const outfitGarmentIds = (outfit: RecommendedOutfit) => [
  outfit.slots.onepiece, outfit.slots.tops, outfit.slots.outerwear, outfit.slots.bottoms, outfit.slots.shoes, ...outfit.slots.accessories,
].filter((item): item is Garment => Boolean(item)).map((item) => item.id);

/** Đổi riêng một ô trên máy chủ, giữ nguyên các món còn lại; null khi không còn món thay hợp lệ. */
export async function swapSlotGarment(currentOutfit: RecommendedOutfit, slot: SlotName, vibe: Vibe, weather: WeatherNow | null): Promise<RecommendedOutfit | null> {
  const result = await apiRequest<{ outfit: OutfitSuggestion | null }>('/api/outfit-recommendations/swap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vibe, weather: weather ? toWeatherInput(weather) : DEFAULT_WEATHER_INPUT, slot, garmentIds: outfitGarmentIds(currentOutfit) }),
  });
  return result.outfit ? toOutfit(result.outfit, weather) : null;
}
