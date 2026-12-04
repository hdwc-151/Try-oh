import type { Garment } from '../../../types/fitting-room'
import { inferColorFromName } from './attribute-inferrer'
import type { RecommendationWeatherInput } from './types'

export type ClosetGapInsight = {
  type: 'missing_essential' | 'weather_gap' | 'palette_gap'
  title: string
  description: string
  suggestedItem: string
  benefitText: string
}

/**
 * Phân tích khoảng trống tủ đồ (Closet Gap Analysis).
 * Giúp người dùng biết nên bổ sung món gì để tối đa hóa số cách phối đồ.
 */
export function analyzeClosetGaps(
  garments?: Garment[] | null,
  weather?: RecommendationWeatherInput
): ClosetGapInsight[] {
  const safeGarments = (garments || []).filter((g) => g && typeof g.category === 'string')
  const tops = safeGarments.filter((g) => g.category === 'tops')
  const bottoms = safeGarments.filter((g) => g.category === 'bottoms')
  const outers = safeGarments.filter((g) => g.category === 'outerwear')
  const shoes = safeGarments.filter((g) => g.category === 'shoes')
  // Đồ một mảnh (váy liền, jumpsuit, kimono…) tự là một bộ: tủ chỉ có loại này không "thiếu áo/quần".
  const onepieces = safeGarments.filter((g) => g.category === 'onepiece')

  const insights: ClosetGapInsight[] = []

  // 1. Khoảng trống cơ bản: Thiếu áo hoặc thiếu quần
  if (tops.length === 0 && bottoms.length > 0 && onepieces.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: 'Thiếu trang phục phần trên (Áo)',
      description: `Bạn đang có ${bottoms.length} chiếc quần/váy nhưng chưa có chiếc áo nào.`,
      suggestedItem: 'Áo thun trắng basic hoặc sơ mi',
      benefitText: `Thêm 1 chiếc áo sẽ mở khóa ngay ít nhất ${bottoms.length} bộ outfit mới!`,
    })
  } else if (bottoms.length === 0 && tops.length > 0 && onepieces.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: 'Thiếu trang phục phần dưới (Quần/Váy)',
      description: `Bạn đang có ${tops.length} chiếc áo nhưng chưa có chiếc quần hay váy nào.`,
      suggestedItem: 'Quần jean xanh hoặc quần tây đen/be',
      benefitText: `Thêm 1 chiếc quần sẽ mở khóa ngay ít nhất ${tops.length} bộ outfit mới!`,
    })
  } else if (tops.length === 0 && bottoms.length === 0 && onepieces.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: 'Khởi đầu với các món cơ bản',
      description: 'Một tủ đồ con nhộng (Capsule Wardrobe) thường bắt đầu từ 2 áo và 1 quần.',
      suggestedItem: '1 áo thun trắng, 1 sơ mi và 1 quần jeans',
      benefitText: 'Chỉ với 3 món cơ bản là bạn đã có thể bắt đầu phối nhiều phong cách.',
    })
  }

  // 2. Khoảng trống thời tiết (Weather Gap)
  const isCoolOrCold = (weather?.temperatureC ?? 24) < 22 || weather?.condition === 'rainy'
  if (isCoolOrCold && outers.length === 0 && tops.length > 0 && bottoms.length > 0) {
    insights.push({
      type: 'weather_gap',
      title: 'Chưa có áo khoác ngoài cho ngày se lạnh',
      description: 'Thời tiết hiện tại cần lớp giữ ấm nhẹ (layer) để cơ thể thoải mái.',
      suggestedItem: 'Áo khoác blazer mỏng hoặc cardigan',
      benefitText: 'Giúp giữ ấm và tăng gấp đôi số cách biến tấu layer cho các set đồ hiện có.',
    })
  }

  // 3. Khoảng trống bảng màu (Color Palette Gap)
  if (safeGarments.length >= 2) {
    const colors = safeGarments.map((g) => inferColorFromName(g.name || ''))
    const hasLight = colors.some((c) => c === 'white' || c === 'beige')
    const hasDark = colors.some((c) => c === 'black' || c === 'blue' || c === 'gray')

    if (!hasLight && hasDark) {
      insights.push({
        type: 'palette_gap',
        title: 'Bổ sung tông màu sáng (Trắng / Be)',
        description: 'Tủ đồ của bạn chủ yếu là các tông màu tối (đen, xanh đậm, xám).',
        suggestedItem: '1 chiếc áo thun trắng hoặc sơ mi be',
        benefitText: 'Tạo độ tương phản sáng - tối chuẩn mực, giúp outfit nổi bật và trẻ trung hơn.',
      })
    } else if (hasLight && !hasDark) {
      insights.push({
        type: 'palette_gap',
        title: 'Bổ sung tông màu tối (Đen / Xanh navy)',
        description: 'Tủ đồ của bạn chủ yếu là các tông màu sáng.',
        suggestedItem: '1 chiếc quần tây đen hoặc quần jean xanh đậm',
        benefitText: 'Tạo cảm giác vững chãi, thon gọn và cân bằng thị giác cho set đồ.',
      })
    }
  }

  // 4. Khoảng trống giày dép
  if (safeGarments.length >= 2 && shoes.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: 'Chưa có giày dép trong tủ đồ',
      description: 'Giày dép là điểm chốt phong cách cho toàn bộ set đồ.',
      suggestedItem: '1 đôi sneaker trắng thanh lịch',
      benefitText: 'Sneaker trắng có thể phối hoàn hảo với hầu hết mọi loại trang phục.',
    })
  }

  return insights
}
