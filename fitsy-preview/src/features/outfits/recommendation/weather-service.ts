import type { RecommendationWeatherInput, WeatherCondition } from './types'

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
    if (!res.ok) throw new Error('Không thể tải dữ liệu thời tiết')
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number
        precipitation?: number
        weather_code?: number
        wind_speed_10m?: number
      }
    }

    if (!data?.current) throw new Error('Dữ liệu thời tiết không hợp lệ')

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
