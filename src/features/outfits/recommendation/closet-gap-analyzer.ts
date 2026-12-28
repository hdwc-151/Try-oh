import type { Garment } from '../../../types/fitting-room'
import { inferColorFromName } from './attribute-inferrer'
import { colorFamily } from '../../../shared/wardrobe/attribute-facets'
import type { RecommendationWeatherInput } from './types'
import { t } from '../../../i18n'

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
      title: t('Thiếu trang phục phần trên (Áo)'),
      description: t('Bạn đang có {0} chiếc quần/váy nhưng chưa có chiếc áo nào.', bottoms.length),
      suggestedItem: t('Áo thun trắng basic hoặc sơ mi'),
      benefitText: t('Thêm 1 chiếc áo sẽ mở khóa ngay ít nhất {0} bộ outfit mới!', bottoms.length),
    })
  } else if (bottoms.length === 0 && tops.length > 0 && onepieces.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: t('Thiếu trang phục phần dưới (Quần/Váy)'),
      description: t('Bạn đang có {0} chiếc áo nhưng chưa có chiếc quần hay váy nào.', tops.length),
      suggestedItem: t('Quần jean xanh hoặc quần tây đen/be'),
      benefitText: t('Thêm 1 chiếc quần sẽ mở khóa ngay ít nhất {0} bộ outfit mới!', tops.length),
    })
  } else if (tops.length === 0 && bottoms.length === 0 && onepieces.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: t('Khởi đầu với các món cơ bản'),
      description: t('Một tủ đồ con nhộng (Capsule Wardrobe) thường bắt đầu từ 2 áo và 1 quần.'),
      suggestedItem: t('1 áo thun trắng, 1 sơ mi và 1 quần jeans'),
      benefitText: t('Chỉ với 3 món cơ bản là bạn đã có thể bắt đầu phối nhiều phong cách.'),
    })
  }

  // 2. Khoảng trống thời tiết (Weather Gap)
  const isCoolOrCold = (weather?.temperatureC ?? 24) < 22 || weather?.condition === 'rainy'
  if (isCoolOrCold && outers.length === 0 && tops.length > 0 && bottoms.length > 0) {
    insights.push({
      type: 'weather_gap',
      title: t('Chưa có áo khoác ngoài cho ngày se lạnh'),
      description: t('Thời tiết hiện tại cần lớp giữ ấm nhẹ (layer) để cơ thể thoải mái.'),
      suggestedItem: t('Áo khoác blazer mỏng hoặc cardigan'),
      benefitText: t('Giúp giữ ấm và tăng gấp đôi số cách biến tấu layer cho các set đồ hiện có.'),
    })
  }

  // 3. Khoảng trống bảng màu (Color Palette Gap)
  if (safeGarments.length >= 2) {
    // Ưu tiên màu AI đọc từ ảnh; món chưa có thuộc tính mới đoán màu qua tên.
    const colors = safeGarments.map((g) => {
      const read = g.attributes?.colors?.[0]
      return (read && colorFamily(read)) || inferColorFromName(g.name || '')
    })
    const hasLight = colors.some((c) => c === 'white' || c === 'beige' || c === 'cream')
    const hasDark = colors.some((c) => c === 'black' || c === 'blue' || c === 'gray' || c === 'navy')

    if (!hasLight && hasDark) {
      insights.push({
        type: 'palette_gap',
        title: t('Bổ sung tông màu sáng (Trắng / Be)'),
        description: t('Tủ đồ của bạn chủ yếu là các tông màu tối (đen, xanh đậm, xám).'),
        suggestedItem: t('1 chiếc áo thun trắng hoặc sơ mi be'),
        benefitText: t('Tạo độ tương phản sáng - tối chuẩn mực, giúp outfit nổi bật và trẻ trung hơn.'),
      })
    } else if (hasLight && !hasDark) {
      insights.push({
        type: 'palette_gap',
        title: t('Bổ sung tông màu tối (Đen / Xanh navy)'),
        description: t('Tủ đồ của bạn chủ yếu là các tông màu sáng.'),
        suggestedItem: t('1 chiếc quần tây đen hoặc quần jean xanh đậm'),
        benefitText: t('Tạo cảm giác vững chãi, thon gọn và cân bằng thị giác cho set đồ.'),
      })
    }
  }

  // 4. Khoảng trống giày dép
  if (safeGarments.length >= 2 && shoes.length === 0) {
    insights.push({
      type: 'missing_essential',
      title: t('Chưa có giày dép trong tủ đồ'),
      description: t('Giày dép là điểm chốt phong cách cho toàn bộ set đồ.'),
      suggestedItem: t('1 đôi sneaker trắng thanh lịch'),
      benefitText: t('Sneaker trắng có thể phối hoàn hảo với hầu hết mọi loại trang phục.'),
    })
  }

  return insights
}
