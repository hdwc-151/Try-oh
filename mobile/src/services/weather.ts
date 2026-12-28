import type { AppIconName } from '@/components/icon';
import { t } from '@/i18n';

export type City = { id: string; name: string; latitude: number; longitude: number };

export const CITIES: City[] = [
  { id: 'hcm', name: t('TP. Hồ Chí Minh'), latitude: 10.8231, longitude: 106.6297 },
  { id: 'hn', name: t('Hà Nội'), latitude: 21.0285, longitude: 105.8542 },
  { id: 'dn', name: t('Đà Nẵng'), latitude: 16.0544, longitude: 108.2022 },
  { id: 'hp', name: t('Hải Phòng'), latitude: 20.8449, longitude: 106.6881 },
  { id: 'ct', name: t('Cần Thơ'), latitude: 10.0452, longitude: 105.7469 },
  { id: 'hue', name: t('Huế'), latitude: 16.4637, longitude: 107.5909 },
  { id: 'nt', name: 'Nha Trang', latitude: 12.2388, longitude: 109.1967 },
  { id: 'dl', name: t('Đà Lạt'), latitude: 11.9404, longitude: 108.4583 },
];
export const DEFAULT_CITY = CITIES[0];

export type WeatherNow = {
  temperature: number;
  feelsLike: number;
  /** Cảm giác nóng nhất / lạnh nhất trong khoảng thời gian sắp ra ngoài (12 giờ tới). */
  feelsMax: number;
  feelsMin: number;
  /** Khả năng mưa cao nhất trong 12 giờ tới (không tính những giờ đã qua). */
  rainChance: number;
  raining: boolean;
  code: number;
};

/** Số giờ tính từ bây giờ dùng để quyết định mặc gì: đủ cho một ngày đi học/đi làm. */
const OUTING_HOURS = 12;

/** Mã thời tiết WMO (Open-Meteo) → mô tả ngắn và icon hệ thống (SF Symbols / Material Symbols). */
export function describeWeather(code: number): { text: string; icon: AppIconName } {
  if (code === 0) return { text: t('Trời quang'), icon: 'sun' };
  if (code <= 2) return { text: t('Có mây'), icon: 'cloudSun' };
  if (code === 3) return { text: t('Nhiều mây'), icon: 'cloud' };
  if (code === 45 || code === 48) return { text: t('Sương mù'), icon: 'fog' };
  if (code >= 51 && code <= 57) return { text: t('Mưa phùn'), icon: 'drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { text: t('Có mưa'), icon: 'rain' };
  if (code >= 95) return { text: t('Giông'), icon: 'storm' };
  return { text: t('Thay đổi'), icon: 'cloudSun' };
}

const WEATHER_TIMEOUT_MS = 12_000;

/** Open-Meteo: miễn phí, không cần khoá, gọi thẳng từ app (không qua máy chủ Fitsy). */
export async function fetchWeather(city: City, signal?: AbortSignal): Promise<WeatherNow> {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${city.latitude}&longitude=${city.longitude}`
    + '&current=temperature_2m,apparent_temperature,weather_code,precipitation'
    + '&hourly=apparent_temperature,precipitation_probability'
    + '&forecast_days=2&timezone=Asia%2FBangkok';
  // Mạng treo (wifi cần đăng nhập, sóng yếu) thì fetch có thể không bao giờ xong: tự huỷ sau 12 giây
  // để thẻ báo lỗi và vẫn gợi ý theo thời tiết mặc định, thay vì hiện skeleton mãi.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', forwardAbort);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(t('Không tải được thời tiết.'));
    return parseWeather(await response.json());
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

type ForecastBody = {
  current?: { time?: string; temperature_2m?: number; apparent_temperature?: number; weather_code?: number; precipitation?: number };
  hourly?: { time?: string[]; apparent_temperature?: (number | null)[]; precipitation_probability?: (number | null)[] };
};

/**
 * Trước đây lấy nhiệt độ lúc mở app và khả năng mưa của cả ngày (kể cả giờ đã qua, ban đêm),
 * nên 6 giờ sáng mát mẻ sẽ gợi ý áo khoác cho cả buổi trưa 35°C. Giờ xét 12 giờ tới.
 */
export function parseWeather(body: ForecastBody): WeatherNow {
  const current = body.current ?? {};
  const code = current.weather_code ?? 0;
  const temperature = current.temperature_2m ?? 0;
  const feelsLike = current.apparent_temperature ?? temperature;
  const times = body.hourly?.time ?? [];
  // Giờ hiện tại theo cùng múi giờ với dữ liệu ("2026-11-19T12:15" → "2026-11-19T12").
  const hourKey = current.time?.slice(0, 13);
  const start = Math.max(0, hourKey ? times.findIndex((time) => time.slice(0, 13) === hourKey) : 0);
  const window = (values: (number | null)[] | undefined) =>
    (values ?? []).slice(start, start + OUTING_HOURS).filter((value): value is number => typeof value === 'number');
  const feels = window(body.hourly?.apparent_temperature);
  const rain = window(body.hourly?.precipitation_probability);
  return {
    temperature,
    feelsLike,
    feelsMax: feels.length ? Math.max(feelsLike, ...feels) : feelsLike,
    feelsMin: feels.length ? Math.min(feelsLike, ...feels) : feelsLike,
    rainChance: rain.length ? Math.max(...rain) : 0,
    raining: (current.precipitation ?? 0) > 0 || (code >= 51 && code <= 82) || code >= 95,
    code,
  };
}
