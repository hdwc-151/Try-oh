import type { Occasion, WeatherCondition } from './types'

export type ScheduledEventPreset = {
  id: string
  name: string
  icon: string
  occasion: Occasion
  hint: string
  suggestedTemperatureC?: number
  suggestedCondition?: WeatherCondition
  preferShortsOrLight?: boolean
  avoidHeavyLayers?: boolean
}

export type EventInferenceResult = {
  eventName: string
  occasion: Occasion
  hint: string
  suggestedTemperatureC?: number
  suggestedCondition?: WeatherCondition
  preferShortsOrLight?: boolean
  avoidHeavyLayers?: boolean
}

export const EVENT_PRESETS: ScheduledEventPreset[] = [
  {
    id: 'beach_trip',
    name: 'Đi biển',
    icon: '🏖️',
    occasion: 'casual',
    hint: 'Trang phục thoáng mát, quần short hoặc chân váy',
    suggestedTemperatureC: 33,
    suggestedCondition: 'sunny',
    preferShortsOrLight: true,
    avoidHeavyLayers: true,
  },
  {
    id: 'work_meeting',
    name: 'Đi làm',
    icon: '💼',
    occasion: 'work',
    hint: 'Trang phục lịch sự, chỉn chu (sơ mi, quần âu, blazer)',
    suggestedTemperatureC: 24,
    suggestedCondition: 'cloudy',
    avoidHeavyLayers: false,
  },
  {
    id: 'casual_walk',
    name: 'Dạo phố',
    icon: '☕',
    occasion: 'casual',
    hint: 'Trang phục thoải mái, trẻ trung, năng động',
    suggestedTemperatureC: 25,
    suggestedCondition: 'cloudy',
  },
  {
    id: 'romantic_date',
    name: 'Hẹn hò',
    icon: '🌹',
    occasion: 'party',
    hint: 'Phong cách thanh lịch, có điểm nhấn tinh tế',
    suggestedTemperatureC: 24,
    suggestedCondition: 'cloudy',
  },
  {
    id: 'evening_party',
    name: 'Dự tiệc',
    icon: '✨',
    occasion: 'party',
    hint: 'Trang phục nổi bật, sang trọng, thanh lịch',
    suggestedTemperatureC: 25,
    suggestedCondition: 'cloudy',
  },
  {
    id: 'gym_sport',
    name: 'Thể thao',
    icon: '🏃',
    occasion: 'sport',
    hint: 'Đồ co giãn, thấm hút mồ hôi, năng động',
    suggestedTemperatureC: 26,
    suggestedCondition: 'sunny',
    preferShortsOrLight: true,
    avoidHeavyLayers: true,
  },
]

/**
 * Suy luận hoàn cảnh và thời tiết từ nội dung sự kiện do người dùng nhập tự do.
 */
export function inferOccasionFromEventText(text: string): EventInferenceResult {
  const safeText = (text || '').trim()
  const t = safeText.toLowerCase()

  // 1. Đi biển, đi bơi, resort nhiệt đới
  if (
    t.includes('bơi') ||
    t.includes('biển') ||
    t.includes('beach') ||
    t.includes('swim') ||
    t.includes('nha trang') ||
    t.includes('vũng tàu') ||
    t.includes('phú quốc') ||
    t.includes('đà nẵng') ||
    t.includes('quy nhơn') ||
    t.includes('hè')
  ) {
    return {
      eventName: safeText,
      occasion: 'casual',
      hint: 'Đi biển / bơi: Trang phục thoáng mát, quần short/chân váy ngắn, không dùng đồ len hay áo khoác dày.',
      suggestedTemperatureC: 33,
      suggestedCondition: 'sunny',
      preferShortsOrLight: true,
      avoidHeavyLayers: true,
    }
  }

  // 2. Đi Đà Lạt, Sa Pa, vùng lạnh, mùa đông
  if (
    t.includes('đà lạt') ||
    t.includes('sapa') ||
    t.includes('mùa đông') ||
    t.includes('lạnh') ||
    t.includes('núi') ||
    t.includes('tuyết')
  ) {
    return {
      eventName: safeText,
      occasion: 'casual',
      hint: 'Vùng lạnh: Ưu tiên áo ấm, áo khoác layer và quần dài giữ ấm.',
      suggestedTemperatureC: 16,
      suggestedCondition: 'cold',
      avoidHeavyLayers: false,
    }
  }

  // 3. Công việc, họp, phỏng vấn
  if (
    t.includes('họp') ||
    t.includes('công ty') ||
    t.includes('phỏng vấn') ||
    t.includes('gặp khách') ||
    t.includes('thuyết trình') ||
    t.includes('đi làm') ||
    t.includes('văn phòng') ||
    t.includes('hội thảo')
  ) {
    return {
      eventName: safeText,
      occasion: 'work',
      hint: 'Công việc / Phỏng vấn: Phong cách công sở chỉn chu, lịch sự (sơ mi, quần âu, blazer).',
      suggestedTemperatureC: 24,
      suggestedCondition: 'cloudy',
    }
  }

  // 4. Tiệc tùng, hẹn hò, sinh nhật, bar
  if (
    t.includes('tiệc') ||
    t.includes('hẹn hò') ||
    t.includes('sinh nhật') ||
    t.includes('bar') ||
    t.includes('ăn tối') ||
    t.includes('cưới') ||
    t.includes('gala')
  ) {
    return {
      eventName: safeText,
      occasion: 'party',
      hint: 'Tiệc tùng / Hẹn hò: Trang phục sang trọng, nổi bật và tinh tế.',
      suggestedTemperatureC: 25,
      suggestedCondition: 'cloudy',
    }
  }

  // 5. Thể thao, gym, chạy bộ
  if (
    t.includes('chạy') ||
    t.includes('gym') ||
    t.includes('thể thao') ||
    t.includes('bóng') ||
    t.includes('cầu lông') ||
    t.includes('yoga') ||
    t.includes('vận động')
  ) {
    return {
      eventName: safeText,
      occasion: 'sport',
      hint: 'Thể thao: Đồ co giãn, thấm hút tốt và giày thể thao chuyên dụng.',
      suggestedTemperatureC: 26,
      suggestedCondition: 'sunny',
      preferShortsOrLight: true,
      avoidHeavyLayers: true,
    }
  }

  // Mặc định
  return {
    eventName: safeText,
    occasion: 'casual',
    hint: 'Dạo phố, sinh hoạt thường ngày thoải mái.',
    suggestedTemperatureC: 25,
    suggestedCondition: 'cloudy',
  }
}
