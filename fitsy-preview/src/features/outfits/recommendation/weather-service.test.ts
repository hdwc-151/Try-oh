import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCurrentWeather } from './weather-service'

describe('Weather Service', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('fetches sunny weather and returns correct formatted result', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 28.4,
          precipitation: 0.0,
          weather_code: 0, // clear sky
          wind_speed_10m: 10,
        },
      }),
    })

    const weather = await fetchCurrentWeather(21.0285, 105.8542)
    expect(weather.isFallback).toBe(false)
    expect(weather.temperatureC).toBe(28)
    expect(weather.condition).toBe('sunny')
  })

  it('classifies rainy weather when precipitation > 0.5 or code indicates rain', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 23.2,
          precipitation: 2.5,
          weather_code: 61,
          wind_speed_10m: 12,
        },
      }),
    })

    const weather = await fetchCurrentWeather(21.03, 105.85)
    expect(weather.condition).toBe('rainy')
    expect(weather.temperatureC).toBe(23)
  })

  it('classifies cold weather when temperature is under 18°C', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 14.8,
          precipitation: 0,
          weather_code: 2,
          wind_speed_10m: 8,
        },
      }),
    })

    const weather = await fetchCurrentWeather()
    expect(weather.condition).toBe('cold')
    expect(weather.temperatureC).toBe(15)
  })

  it('classifies windy weather when wind speed is above 20 km/h', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 24,
          precipitation: 0,
          weather_code: 2,
          wind_speed_10m: 26,
        },
      }),
    })

    const weather = await fetchCurrentWeather()
    expect(weather.condition).toBe('windy')
  })

  it('falls back gracefully to default values on network or API failure', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    const weather = await fetchCurrentWeather()
    expect(weather.isFallback).toBe(true)
    expect(weather.temperatureC).toBe(25)
    expect(weather.condition).toBe('cloudy')
  })

  it('falls back gracefully when API returns non-ok response', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    })

    const weather = await fetchCurrentWeather(10.82, 106.63)
    expect(weather.isFallback).toBe(true)
    expect(weather.temperatureC).toBe(25)
  })

  it('handles invalid or non-numeric coordinate inputs safely', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 22,
          precipitation: 0,
          weather_code: 1,
          wind_speed_10m: 5,
        },
      }),
    })

    const weather = await fetchCurrentWeather(NaN, undefined)
    expect(weather.isFallback).toBe(false)
  })
})
