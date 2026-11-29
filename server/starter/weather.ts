import type { City } from './cities.js'

export type CurrentWeather = {
  temperature: number; feelsLike: number; maxTemperature: number; rainChance: number;
  raining: boolean; code: number; asOf: string
}

/** One cache entry per supported city. Failed requests can be retried immediately. */
export function createWeatherReader(fetcher: typeof fetch = fetch, apiKey = process.env.OPEN_METEO_API_KEY) {
  const cache = new Map<string, { at: number; value: CurrentWeather }>()
  const pending = new Map<string, Promise<CurrentWeather>>()
  async function load(city: City): Promise<CurrentWeather> {
    const endpoint = new URL('https://' + (apiKey ? 'customer-api' : 'api') + '.open-meteo.com/v1/forecast')
    endpoint.search = new URLSearchParams({
      latitude: String(city.latitude), longitude: String(city.longitude),
      current: 'temperature_2m,apparent_temperature,weather_code,precipitation',
      daily: 'temperature_2m_max,precipitation_probability_max', forecast_days: '1',
      timezone: 'Asia/Ho_Chi_Minh', timeformat: 'unixtime',
    }).toString()
    if (apiKey) endpoint.searchParams.set('apikey', apiKey)
    const res = await fetcher(endpoint, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) throw new Error('Thời tiết tạm thời không khả dụng.')
    const { current, daily } = await res.json()
    const temperature = current?.temperature_2m
    const feelsLike = current?.apparent_temperature
    const maxTemperature = daily?.temperature_2m_max?.[0]
    const rainChance = daily?.precipitation_probability_max?.[0]
    const code = current?.weather_code
    if (![temperature, feelsLike, maxTemperature, rainChance, code, current?.precipitation, current?.time].every(Number.isFinite)
        || Math.abs(temperature) > 60 || rainChance < 0 || rainChance > 100) throw new Error('Dữ liệu thời tiết chưa đầy đủ.')
    return { temperature, feelsLike, maxTemperature, rainChance, code,
      raining: current.precipitation > 0 || (code >= 51 && code <= 82) || code >= 95,
      asOf: new Date(current.time * 1000).toISOString() }
  }

  return (city: City): Promise<CurrentWeather> => {
    const saved = cache.get(city.id)
    if (saved && Date.now() - saved.at < 30 * 60_000) return Promise.resolve(saved.value)
    const running = pending.get(city.id)
    if (running) return running
    const job = load(city).then(value => { cache.set(city.id, { at: Date.now(), value }); return value })
      .finally(() => pending.delete(city.id))
    pending.set(city.id, job)
    return job
  }
}
