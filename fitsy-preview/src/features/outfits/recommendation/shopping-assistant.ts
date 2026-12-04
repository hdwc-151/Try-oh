import type { Garment } from '../../../types/fitting-room'
import { analyzeClosetGaps } from './closet-gap-analyzer'
import type { RecommendationWeatherInput } from './types'

export type ShoppingItem = {
  id: string
  name: string
  reason: string
  category: 'tops' | 'bottoms' | 'outerwear' | 'shoes' | 'accessories'
  colorRecommendation: string
  priority: 'high' | 'medium'
  isPurchased: boolean
}

/**
 * Sinh danh sách món đồ gợi ý mua sắm thông minh dựa trên phân tích khoảng trống tủ đồ.
 * Lấy cảm hứng từ shopping module trong daily-fit.
 */
export function generateSmartShoppingList(
  garments?: Garment[] | null,
  weather?: RecommendationWeatherInput
): ShoppingItem[] {
  const safeGarments = (garments || []).filter((g) => g && typeof g.category === 'string')
  const gaps = analyzeClosetGaps(safeGarments, weather)
  const items: ShoppingItem[] = []

  const tops = safeGarments.filter((g) => g.category === 'tops')
  const bottoms = safeGarments.filter((g) => g.category === 'bottoms')
  const outers = safeGarments.filter((g) => g.category === 'outerwear')
  const shoes = safeGarments.filter((g) => g.category === 'shoes')

  const isCoolOrCold = (weather?.temperatureC ?? 24) < 22 || weather?.condition === 'rainy'

  // Ưu tiên cao: Thiếu áo hoặc thiếu quần
  if (bottoms.length === 0) {
    items.push({
      id: 'shop-bot-1',
      name: 'Quần tây dáng suông (Trousers) hoặc Quần jean xanh',
      category: 'bottoms',
      reason: 'Thiếu quần/váy để tạo nên một bộ outfit hoàn chỉnh.',
      colorRecommendation: 'Đen, Xám hoặc Xanh denim',
      priority: 'high',
      isPurchased: false,
    })
  }

  if (tops.length === 0) {
    items.push({
      id: 'shop-top-1',
      name: 'Áo thun cotton basic cổ tròn',
      category: 'tops',
      reason: 'Món đồ nền tảng dễ kết hợp nhất với mọi loại quần.',
      colorRecommendation: 'Trắng hoặc Đen',
      priority: 'high',
      isPurchased: false,
    })
  }

  // Thiếu áo khoác ngoài khi thời tiết mát/lạnh
  if (outers.length === 0) {
    items.push({
      id: 'shop-outer-1',
      name: 'Áo khoác Blazer mỏng hoặc Cardigan dệt kim',
      category: 'outerwear',
      reason: isCoolOrCold
        ? 'Thời tiết mát mẻ/se lạnh cần lớp khoác ngoài giữ ấm và tạo chiều sâu trang phục.'
        : 'Bổ sung lớp khoác ngoài (layer) giúp nhân đôi số cách biến tấu cho tủ đồ.',
      colorRecommendation: 'Be, Đen hoặc Xám trung tính',
      priority: isCoolOrCold ? 'high' : 'medium',
      isPurchased: false,
    })
  }

  // Thiếu giày cơ bản
  if (shoes.length === 0) {
    items.push({
      id: 'shop-shoe-1',
      name: 'Giày sneaker trắng cổ thấp (White Sneakers)',
      category: 'shoes',
      reason: 'Đôi giày vạn năng có thể đi cùng cả quần âu, quần jean lẫn chân váy.',
      colorRecommendation: 'Trắng tinh / Trắng ngà',
      priority: tops.length > 0 && bottoms.length > 0 ? 'high' : 'medium',
      isPurchased: false,
    })
  }

  // Tủ đồ ít đồ sáng màu
  const hasPaletteGap = gaps.some((g) => g.type === 'palette_gap')
  if (hasPaletteGap && items.length < 4) {
    items.push({
      id: 'shop-palette-1',
      name: 'Áo sơ mi hoặc áo phông màu Trắng / Be sáng',
      category: 'tops',
      reason: 'Tạo độ tương phản sáng - tối bắt mắt cho các món đồ tối màu hiện có.',
      colorRecommendation: 'Trắng kem hoặc Be nhạt',
      priority: 'medium',
      isPurchased: false,
    })
  }

  return items
}
