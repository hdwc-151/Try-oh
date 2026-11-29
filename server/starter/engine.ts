import { occasionAdjustment } from './occasions.js';
import type {

  OutfitScoreBreakdown,
  ScoreBand,

  WardrobeItem,
  WeatherSnapshot,
} from './types.js';

function circularHueDiff(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function formatScoreVi(score: number): string {
  const clamped = Math.max(0, Math.min(100, score));
  return clamped.toFixed(2).replace('.', ',');
}

function classifyBand(score: number): { band: ScoreBand; label: string } {
  if (score >= 95) return { band: 'editorial', label: 'Chuẩn Editorial' };
  if (score >= 85) return { band: 'noi-bat', label: 'Nổi bật' };
  if (score >= 70) return { band: 'hai-hoa', label: 'Hài hòa' };
  if (score >= 50) return { band: 'an-toan', label: 'An toàn' };
  return { band: 'lech-tong', label: 'Lệch tông' };
}

/**
 * Deterministic 5-axis 0đ scoring engine.
 * Produces continuous 2-decimal scores (e.g., 96,67 or 69,69) with clear Vietnamese reasoning.
 */
export function evaluateOutfit(
  items: WardrobeItem[],
  options: { weather?: WeatherSnapshot; preferStreetwear?: boolean; occasion?: string } = {}
): OutfitScoreBreakdown {
  if (items.length < 2) {
    return {
      score: 0,
      formattedScore: '0,00',
      vetoed: true,
      vetoReason: 'Cần ít nhất 2 món đồ để tạo bộ trang phục.',
      band: 'lech-tong',
      bandLabel: 'Lệch tông',
      reason: 'Chưa đủ món đồ để chấm điểm.',
      axes: { color: 0, silhouette: 0, formality: 0, weather: 0, contrast: 0 },
    };
  }

  const reasons: string[] = [];

  // 1. HARD VETO: High-chroma clashing colors (e.g., bright red top + bright green/blue pants)
  const highChroma = items.filter((i) => !i.isNeutral && i.hsv.s > 65);
  if (highChroma.length >= 2) {
    for (let i = 0; i < highChroma.length; i++) {
      for (let j = i + 1; j < highChroma.length; j++) {
        const hueGap = circularHueDiff(highChroma[i]!.hsv.h, highChroma[j]!.hsv.h);
        if (hueGap > 35) {
          return {
            score: 0,
            formattedScore: '0,00',
            vetoed: true,
            vetoReason: 'Xung đột 2 màu bão hòa gắt (chặn phối lệch tông).',
            band: 'lech-tong',
            bandLabel: 'Lệch tông',
            reason: 'Loại tự động: hai món màu gắt xung đột sắc độ.',
            axes: { color: 0, silhouette: 0, formality: 0, weather: 0, contrast: 0 },
          };
        }
      }
    }
  }

  // 2. HARD VETO: Pattern clash (>= 2 bold patterns)
  const boldPatterns = items.filter((i) => i.pattern === 'bold');
  if (boldPatterns.length >= 2) {
    return {
      score: 0,
      formattedScore: '0,00',
      vetoed: true,
      vetoReason: 'Quá nhiều họa tiết lớn gây rối mắt.',
      band: 'lech-tong',
      bandLabel: 'Lệch tông',
      reason: 'Loại tự động: không ghép 2 món cùng họa tiết lớn.',
      axes: { color: 0, silhouette: 0, formality: 0, weather: 0, contrast: 0 },
    };
  }

  // 3. HARD VETO: Formality gap >= 2 between primary garments
  const primary = items.filter((i) =>
    ['top', 'bottom', 'dress', 'outerwear'].includes(i.category)
  );
  const formalities = primary.map((i) => i.formality);
  const formalityGap =
    formalities.length >= 2 ? Math.max(...formalities) - Math.min(...formalities) : 0;
  if (formalityGap >= 2) {
    return {
      score: 0,
      formattedScore: '0,00',
      vetoed: true,
      vetoReason: 'Lệch độ trang trọng quá 1 bậc (ví dụ đồ tiệc + đồ ở nhà).',
      band: 'lech-tong',
      bandLabel: 'Lệch tông',
      reason: 'Loại tự động: chênh lệch phong cách trang trọng quá lớn.',
      axes: { color: 0, silhouette: 0, formality: 0, weather: 0, contrast: 0 },
    };
  }

  // --- AXIS 1: COLOR HARMONY (max 30) ---
  const nonNeutrals = items.filter((i) => !i.isNeutral);
  let colorScore = 24;
  if (nonNeutrals.length === 0) {
    colorScore = 27.65;
    reasons.push('Phối trung tính tối giản an toàn');
  } else if (nonNeutrals.length === 1) {
    const accentSat = nonNeutrals[0]!.hsv.s;
    colorScore = 28.5 + Math.min(1.5, (100 - Math.abs(accentSat - 55)) / 66);
    reasons.push('Nền trung tính + 1 điểm nhấn màu chuẩn 60-30-10');
  } else {
    const gap = circularHueDiff(nonNeutrals[0]!.hsv.h, nonNeutrals[1]!.hsv.h);
    if (gap <= 15) {
      colorScore = 27.2 - gap * 0.08;
      reasons.push('Phối đơn sắc đồng điệu');
    } else if (gap <= 35) {
      colorScore = 25.4 - (gap - 15) * 0.12;
      reasons.push('Phối màu tương đồng dịu mắt');
    } else {
      colorScore = Math.max(14.5, 22 - gap * 0.05);
    }
  }

  // --- AXIS 2: SILHOUETTE / PROPORTION (max 25) ---
  const top = items.find((i) => i.category === 'top');
  const bottom = items.find((i) => i.category === 'bottom');
  let silhouetteScore = 21.5;
  if (top && bottom) {
    if (
      (top.fit === 'fitted' && bottom.fit === 'oversized') ||
      (top.fit === 'oversized' && bottom.fit === 'fitted')
    ) {
      silhouetteScore = 24.75;
      reasons.push('Cân bằng tỷ lệ phom ôm–rộng');
    } else if (top.fit === 'regular' && bottom.fit === 'regular') {
      silhouetteScore = 22.4;
    } else if (top.fit === 'oversized' && bottom.fit === 'oversized') {
      silhouetteScore = options.preferStreetwear ? 22.8 : 16.2;
    } else {
      silhouetteScore = 23.1;
    }
  }

  // --- AXIS 3: FORMALITY & PATTERN COHERENCE (max 20) ---
  let formalityScore = formalityGap === 0 ? 18.8 : 15.6;
  if (boldPatterns.length <= 1) {
    formalityScore += 1.05;
  }

  const context = occasionAdjustment(primary, options.occasion);
  if (context) {
    formalityScore = Math.max(0, formalityScore - context.penalty);
    reasons.unshift(context.reason);
  }

  // --- AXIS 4: WEATHER FIT (max 15) ---
  let weatherScore = 13.5;
  const weather = options.weather;
  if (weather) {
    const maxWarmth = Math.max(...items.map((i) => i.warmth));
    const hasOuterwear = items.some((i) => i.category === 'outerwear');
    if (weather.temperatureC > 28) {
      if (maxWarmth === 3) {
        weatherScore = 4.2;
      } else {
        weatherScore = 14.65;
        reasons.push(`Thoáng mát hợp trời ${Math.round(weather.temperatureC)}°C`);
      }
    } else if (weather.temperatureC < 20) {
      if (hasOuterwear || maxWarmth >= 2) {
        weatherScore = 14.8;
        reasons.push(`Giữ ấm tốt cho trời ${Math.round(weather.temperatureC)}°C`);
      } else {
        weatherScore = 7.5;
      }
    } else {
      weatherScore = 14.35;
      reasons.push(`Hợp thời tiết ${weather.city ? weather.city + ' ' : ''}${Math.round(weather.temperatureC)}°C`);
    }
  }

  // --- AXIS 5: VALUE CONTRAST & FRESHNESS (max 10) ---
  const brightnessValues = items.map((i) => i.hsv.v);
  const vSpan = Math.max(...brightnessValues) - Math.min(...brightnessValues);
  const contrastScore = Math.min(9.95, 6.2 + (vSpan / 100) * 3.75);

  const rawTotal = colorScore + silhouetteScore + formalityScore + weatherScore + contrastScore;
  const finalScore = Math.round(Math.min(100, Math.max(0, rawTotal)) * 100) / 100;
  const { band, label } = classifyBand(finalScore);

  return {
    score: finalScore,
    formattedScore: formatScoreVi(finalScore),
    vetoed: false,
    band,
    bandLabel: label,
    reason: reasons.slice(0, 3).join(' · ') || 'Tổng thể cân bằng, dễ ứng dụng hằng ngày',
    axes: {
      color: Number(colorScore.toFixed(2)),
      silhouette: Number(silhouetteScore.toFixed(2)),
      formality: Number(formalityScore.toFixed(2)),
      weather: Number(weatherScore.toFixed(2)),
      contrast: Number(contrastScore.toFixed(2)),
    },
  };
}
