import { beforeEach, describe, expect, it } from 'vitest'
import { readCachedWeather, WEATHER_CACHE_TTL_MS, writeCachedWeather } from './weather-service'

describe('bộ nhớ thời tiết của gợi ý', () => {
  beforeEach(() => localStorage.clear())

  it('đọc lại thời tiết đã lấy trong 1 giờ', () => {
    writeCachedWeather({ temperatureC: 31, condition: 'sunny' }, 1_000)
    expect(readCachedWeather(1_000 + WEATHER_CACHE_TTL_MS - 1)).toEqual({ temperatureC: 31, condition: 'sunny', fetchedAt: 1_000 })
  })

  it('quá 1 giờ hoặc dữ liệu hỏng thì coi như chưa có', () => {
    writeCachedWeather({ temperatureC: 31, condition: 'sunny' }, 1_000)
    expect(readCachedWeather(1_000 + WEATHER_CACHE_TTL_MS + 1)).toBeNull()
    localStorage.setItem('fitsy:recommendation-weather', '{bad')
    expect(readCachedWeather()).toBeNull()
  })
})
