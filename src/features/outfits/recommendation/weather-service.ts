import type { RecommendationWeatherInput, WeatherCondition } from './types'
import { t } from '../../../i18n'

export type FetchedWeather = RecommendationWeatherInput & { isFallback: boolean }

export async function fetchCurrentWeather(latitude?: number, longitude?: number): Promise<FetchedWeather> {
  // Mặc định tọa độ Hà Nội nếu không có geolocation
  // Làm tròn 2 chữ số (~1 km) để không gửi vị trí chính xác cho bên thứ ba.
  const validLat = typeof latitude === 'number' && Number.isFinite(latitude)
  const validLon = typeof longitude === 'number' && Number.isFinite(longitude)
  const lat = validLat ? Math.round(latitude * 100) / 100 : 21.03
  const lon = validLon ? Math.round(longitude * 100) / 100 : 105.85

  try {
    // Open-Meteo free API (giống cơ chế của vsahasi/daily-fit)
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m`
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(6000) : undefined
    const res = await fetch(url, signal ? { signal } : undefined)
    if (!res.ok) throw new Error(t('Không thể tải dữ liệu thời tiết'))
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number
        precipitation?: number
        weather_code?: number
        wind_speed_10m?: number
      }
    }

    if (!data?.current) throw new Error(t('Dữ liệu thời tiết không hợp lệ'))

    const rawTemp = data.current.temperature_2m
    const temp = typeof rawTemp === 'number' && Number.isFinite(rawTemp) ? Math.round(rawTemp) : 25
    const code = typeof data.current.weather_code === 'number' ? data.current.weather_code : 0
    const precip = typeof data.current.precipitation === 'number' ? data.current.precipitation : 0
    const wind = typeof data.current.wind_speed_10m === 'number' ? data.current.wind_speed_10m : 0

    let condition: WeatherCondition = 'cloudy'
    if (precip > 0.5 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) {
      condition = 'rainy'
    } else if (code <= 1) {
      condition = 'sunny'
    } else if (code >= 71 && code <= 77) {
      condition = 'cold'
    } else if (wind > 20) {
      condition = 'windy'
    } else if (temp < 18) {
      condition = 'cold'
    }

    return {
      temperatureC: temp,
      condition,
      isFallback: false,
    }
  } catch {
    // Fallback nếu offline hoặc không có mạng
    return {
      temperatureC: 25,
      condition: 'cloudy',
      isFallback: true,
    }
  }
}

const WEATHER_CACHE_KEY = 'fitsy:recommendation-weather'
export const WEATHER_CACHE_TTL_MS = 60 * 60 * 1000

export type CachedWeather = RecommendationWeatherInput & { fetchedAt: number }

export function readCachedWeather(now = Date.now()): CachedWeather | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(WEATHER_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedWeather>
    if (typeof parsed.temperatureC !== 'number' || typeof parsed.condition !== 'string' || typeof parsed.fetchedAt !== 'number') return null
    if (now - parsed.fetchedAt > WEATHER_CACHE_TTL_MS || parsed.fetchedAt > now) return null
    return { temperatureC: parsed.temperatureC, condition: parsed.condition as WeatherCondition, fetchedAt: parsed.fetchedAt }
  } catch {
    return null
  }
}

export function writeCachedWeather(weather: RecommendationWeatherInput, now = Date.now()) {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ temperatureC: weather.temperatureC, condition: weather.condition, fetchedAt: now }))
  } catch {
    // localStorage có thể bị chặn (chế độ riêng tư): bỏ qua.
  }
}

export async function hasGeolocationPermission(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return false
    const status = await navigator.permissions.query({ name: 'geolocation' })
    return status.state === 'granted'
  } catch {
    return false
  }
}
