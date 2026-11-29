import { expect,it,vi } from 'vitest'
import { createWeatherReader } from './weather.js'
import { CITIES } from './cities.js'
it('shares requests for one city and keeps zero degrees distinct from missing data',async()=>{
  const reply={current:{temperature_2m:0,apparent_temperature:-1,weather_code:3,precipitation:0,time:1800000000},daily:{temperature_2m_max:[2],precipitation_probability_max:[0]}}
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({current:{}})).mockResolvedValueOnce(Response.json(reply))
  const weather=createWeatherReader(fetcher,'')
  await expect(weather(CITIES[0]!)).rejects.toThrow()
  const [a,b]=await Promise.all([weather(CITIES[0]!),weather(CITIES[0]!)])
  expect(a).toEqual(b);expect(a.temperature).toBe(0)
  expect(await weather(CITIES[0]!)).toEqual(a)
  expect(fetcher).toHaveBeenCalledTimes(2)
})
