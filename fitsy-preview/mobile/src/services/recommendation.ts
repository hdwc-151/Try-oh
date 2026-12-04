import { analyzeClosetGaps, type ClosetGapInsight } from '@recommendation/closet-gap-analyzer';
import { generateOutfitRecommendations, getTemperatureBand, swapGarmentInOutfit } from '@recommendation/rule-engine';
import type {
  Occasion,
  OutfitAffinity,
  OutfitRecommendation,
  RecommendationCriteria,
  RecommendationWeatherInput,
} from '@recommendation/types';

import { pickOutfit, seededRandom, temperatureBand, weatherScore } from '@/services/outfit-picker';
import type { WeatherNow } from '@/services/weather';
import type { Garment } from '@/types/api';

export type FallbackOutfitSlots = {
  tops: Garment | null;
  bottoms: Garment | null;
  /** Bộ dự phòng không ghép đồ một mảnh; giữ trường để dùng chung kiểu với bộ của bộ máy. */
  onepiece?: Garment | null;
  outerwear: Garment | null;
  shoes: Garment | null;
  accessories?: Garment[];
};

export interface FallbackOutfit {
  id: string;
  slots: FallbackOutfitSlots;
  score: number;
  title: string;
  explanation: string;
  tags: string[];
  temperatureBand: ReturnType<typeof getTemperatureBand>;
  occasion: Occasion;
  breakdown?: {
    weatherScore: number;
    colorScore: number;
    occasionScore: number;
    layeringScore: number;
    varietyScore: number;
  };
  isFallback: true;
  /** Bộ dự phòng không có hai trường này; khai báo để dùng chung kiểu với bộ của bộ máy. */
  confidence?: undefined;
  isOriginalSet?: undefined;
}

/**
 * Nhãn điểm cho thẻ gợi ý: món đoán từ tên (chưa có thuộc tính AI) thì hiện "Gợi ý thử" thay vì
 * một con số trông chắc chắn; bộ dự phòng không có nhãn.
 */
export function outfitScoreLabel(outfit: RecommendedOutfit): string | null {
  if (outfit.isFallback || outfit.score <= 0) return null;
  return outfit.confidence === 'low' ? 'Gợi ý thử' : outfit.score + '% phù hợp';
}

export type RecommendedOutfit =
  | (OutfitRecommendation & { isFallback?: false })
  | FallbackOutfit;

export type { ClosetGapInsight, Occasion, OutfitRecommendation, RecommendationWeatherInput };

/** 4 dịp dùng chung với bản web: nhãn, biểu tượng và mã dịp. */
export const OCCASIONS: { id: Occasion; label: string; icon: string }[] = [
  { id: 'casual', label: 'Dạo phố', icon: '☕' },
  { id: 'work', label: 'Đi làm', icon: '💼' },
  { id: 'party', label: 'Dự tiệc', icon: '✨' },
  { id: 'sport', label: 'Thể thao', icon: '🏃' },
];

/** Mặc định theo ngày trong tuần: thứ 2 đến thứ 6 là Đi làm, cuối tuần là Dạo phố (giống web). */
export function getDefaultOccasion(): Occasion {
  const day = new Date().getDay();
  return day >= 1 && day <= 5 ? 'work' : 'casual';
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
 * Phụ kiện cho thẻ gợi ý trên mobile: chỉ kèm khi nó thật sự hợp thời tiết (mũ/kính khi nắng,
 * khăn khi lạnh, ô khi mưa), lấy món hợp nhất; không có thời tiết thì không kèm.
 * Bộ máy dùng chung cũng tự chọn phụ kiện hợp thời tiết/hoàn cảnh, nhưng chỉ nhìn một mốc nhiệt độ
 * (và khi không có thời tiết thì chạy trên mốc mặc định 26°C nắng). Mobile có cảm giác nóng nhất/lạnh nhất
 * 12 giờ tới, nên chọn lại bằng cùng thang điểm weatherScore với bộ dự phòng pickOutfit để hai đường nhất quán.
 */
function weatherAccessories(garments: Garment[], weather: WeatherNow | null): Garment[] {
  if (!weather) return [];
  const conditions = { band: temperatureBand(weather), rainy: weather.rainChance >= 50 || weather.raining };
  const best = garments
    .filter((garment) => garment.category === 'accessories')
    .map((garment) => ({ garment, score: weatherScore(garment, conditions) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)[0];
  return best ? [best.garment] : [];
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
      ? 'Trời có mưa — nhớ mang theo áo mưa hoặc ô.'
      : `Khả năng mưa ${weather.rainChance}% — nên mang theo ô phòng hờ.`;
  } else if (isHot && !engineExplanation.includes('nóng')) {
    extraNote = `Nóng nhất cảm giác ${max}°C, ưu tiên chất liệu thoáng mát.`;
  } else if (isCool && !engineExplanation.includes('lạnh') && !engineExplanation.includes('ấm')) {
    extraNote = `Sáng/tối có thể xuống ${min}°C, chuẩn bị thêm lớp khoác nhẹ.`;
  }

  if (!extraNote) return engineExplanation;

  const base = engineExplanation.trim().replace(/\.+$/, '');
  return `${base}. ${extraNote}`;
}

export type RecommendResult = {
  outfits: RecommendedOutfit[];
  gapInsights: ClosetGapInsight[];
  isFallback: boolean;
};

/**
 * Gợi ý outfit cho mobile dùng chung bộ máy rule-engine với web.
 * - Hạn chế tối đa 5 bộ.
 * - Khi không có thời tiết: dùng mặc định 26°C, sunny.
 * - Khi bộ máy trả về rỗng (thiếu áo/quần): trả kèm khoảng trống tủ đồ từ analyzeClosetGaps
 *   và dùng pickOutfit cũ làm phương án dự phòng nếu tủ có ít nhất 2 món khác loại.
 */
export function recommendOutfits(
  garments: Garment[],
  occasion: Occasion = getDefaultOccasion(),
  weather: WeatherNow | null = null,
  recentWornIds?: string[],
  options?: { random?: () => number; affinity?: OutfitAffinity | null }
): RecommendResult {
  const weatherInput = weather ? toWeatherInput(weather) : DEFAULT_WEATHER_INPUT;
  const criteria: RecommendationCriteria = {
    weather: weatherInput,
    occasion,
    recentWornIds,
    // Gu học từ hành vi (áp dụng, lưu, mặc, đổi món, bỏ qua) để xếp hạng bộ hợp người dùng hơn.
    affinity: options?.affinity ?? null,
  };

  const recommendations = generateOutfitRecommendations(garments, criteria, 5);

  if (recommendations.length > 0) {
    const accessories = weatherAccessories(garments, weather);
    const enriched: RecommendedOutfit[] = recommendations.map((rec) => ({
      ...rec,
      // Bộ gốc giữ phụ kiện cùng bộ (vd. đai obi của kimono); bộ khác chọn phụ kiện theo thời tiết.
      slots: { ...rec.slots, accessories: rec.isOriginalSet && rec.slots.accessories?.length ? rec.slots.accessories : accessories },
      explanation: appendWeatherNuance(rec.explanation, weather),
      isFallback: false,
    }));

    return {
      outfits: enriched,
      gapInsights: [],
      isFallback: false,
    };
  }

  // Phân tích khoảng trống tủ đồ khi bộ máy trả về rỗng
  const gapInsights = analyzeClosetGaps(garments, weatherInput);

  // Phương án dự phòng: nếu tủ có ít nhất 2 món thì ghép bộ ngẫu nhiên hợp lý
  if (garments.length >= 2) {
    // Giữ seededRandom theo ngày cho gợi ý hiển thị mặc định trên thẻ để nó ổn định trong ngày.
    // Cho phép truyền hàm random (Math.random) để mỗi lần lắc máy ra bộ khác khi tủ có đủ lựa chọn.
    const todaySeed = new Date().toISOString().slice(0, 10);
    const fallbackRandom = options?.random ?? seededRandom(todaySeed);

    const picked = pickOutfit(garments, {
      random: fallbackRandom,
      maxItems: 4,
      weather,
    });

    if (picked.ids.length >= 2) {
      const chosen = picked.ids
        .map((id) => garments.find((g) => g.id === id))
        .filter((g): g is Garment => Boolean(g));

      // Mỗi món chỉ được nằm ở ô đúng loại của nó (category). Không bao giờ dùng một món cho ô khác loại, không bao giờ trùng id.
      const top = chosen.find((g) => g.category === 'tops') ?? null;
      const bottom = chosen.find((g) => g.category === 'bottoms') ?? null;
      const outer = chosen.find((g) => g.category === 'outerwear') ?? null;
      const shoe = chosen.find((g) => g.category === 'shoes') ?? null;
      const accessories = chosen.filter((g) => g.category === 'accessories');

      // Danh sách các món duy nhất theo loại
      const validSlots = [top, bottom, outer, shoe, ...accessories].filter((g): g is Garment => Boolean(g));

      if (validSlots.length >= 2) {
        let title = '';
        if (outer && top && bottom) {
          title = `${outer.name} + ${top.name} & ${bottom.name}`;
        } else if (top && bottom) {
          title = `${top.name} phối ${bottom.name}`;
        } else {
          // Hiển thị bộ dự phòng đúng các ô thật sự có, không bao giờ hiện tên kiểu X phối X
          const itemNames = [outer?.name, top?.name, bottom?.name, shoe?.name, ...accessories.map((a) => a.name)].filter(
            (n): n is string => Boolean(n)
          );
          if (itemNames.length >= 2) {
            title = `${itemNames.slice(0, -1).join(' + ')} & ${itemNames[itemNames.length - 1]}`;
          } else {
            title = itemNames[0] ?? 'Bộ phối đồ dự phòng';
          }
        }

        const fallbackOutfit: FallbackOutfit = {
          id: `fallback-${validSlots.map((g) => g.id).join('-')}`,
          slots: {
            tops: top,
            bottoms: bottom,
            outerwear: outer,
            shoes: shoe,
            accessories,
          },
          // Bộ dự phòng không qua bộ máy chấm điểm: để 0 thay vì bịa một con số phù hợp.
          score: 0,
          title,
          explanation: picked.reason || 'Gợi ý phối đồ linh hoạt từ các món có sẵn trong tủ đồ.',
          tags: [
            occasion === 'work'
              ? 'Đi làm 💼'
              : occasion === 'party'
                ? 'Dự tiệc ✨'
                : occasion === 'sport'
                  ? 'Thể thao 🏃'
                  : 'Dạo phố ☕',
          ],
          temperatureBand: getTemperatureBand(weatherInput.temperatureC),
          occasion,
          breakdown: {
            weatherScore: 0,
            colorScore: 0,
            occasionScore: 0,
            layeringScore: 0,
            varietyScore: 0,
          },
          isFallback: true,
        };

        return {
          outfits: [fallbackOutfit],
          gapInsights,
          isFallback: true,
        };
      }
    }
  }

  return {
    outfits: [],
    gapInsights,
    isFallback: false,
  };
}

/**
 * Đổi riêng một món đồ trong bộ outfit tại chỗ (in-place swap).
 * Ở chế độ dự phòng không cho phép đổi món.
 */
export function swapSlotGarment(
  currentOutfit: RecommendedOutfit,
  slotCategory: 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes',
  allGarments: Garment[],
  occasion: Occasion,
  weather: WeatherNow | null,
  affinity?: OutfitAffinity | null
): RecommendedOutfit | null {
  if (currentOutfit.isFallback) return null;

  const weatherInput = weather ? toWeatherInput(weather) : DEFAULT_WEATHER_INPUT;
  const criteria: RecommendationCriteria = {
    weather: weatherInput,
    occasion,
    affinity: affinity ?? null,
  };

  // Bộ máy giữ nguyên phụ kiện của bộ đang xem (đã lọc theo thời tiết) khi đổi món.
  const updated = swapGarmentInOutfit(currentOutfit, slotCategory, allGarments, criteria);
  if (!updated) return null;

  return {
    ...updated,
    explanation: appendWeatherNuance(updated.explanation, weather),
    isFallback: false,
  };
}
