export type WeatherCondition = 'sunny' | 'cloudy' | 'rainy' | 'windy' | 'cold'

export type GarmentColorGroup =
  | 'white'
  | 'black'
  | 'gray'
  | 'beige'
  | 'brown'
  | 'blue'
  | 'green'
  | 'red'
  | 'yellow'
  | 'pink'
  | 'other'

export type RecommendationWeatherInput = {
  temperatureC: number
  condition: WeatherCondition
  city?: string
}
