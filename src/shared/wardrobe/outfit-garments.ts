/** Thứ tự hiển thị các món của một bộ: từ trên xuống dưới, phụ kiện sau cùng. */
const CATEGORY_ORDER = ['outerwear', 'onepiece', 'tops', 'bottoms', 'shoes', 'accessories']

/**
 * Danh sách đồ đã phối trong một outfit đã lưu: đối chiếu `garmentIds` với tủ đồ đang có.
 * Món đã bị xoá khỏi tủ không hiện được (không còn ảnh/tên) nên chỉ đếm lại.
 */
export function resolveOutfitGarments<T extends { id: string; category: string }>(garmentIds: readonly string[], garments: readonly T[]): { items: T[]; missingCount: number } {
  const byId = new Map(garments.map((garment) => [garment.id, garment]))
  const ids = [...new Set(garmentIds)]
  const items = ids.map((id) => byId.get(id)).filter((garment): garment is T => Boolean(garment))
  const rank = (category: string) => {
    const index = CATEGORY_ORDER.indexOf(category)
    return index === -1 ? CATEGORY_ORDER.length : index
  }
  items.sort((a, b) => rank(a.category) - rank(b.category))
  return { items, missingCount: ids.length - items.length }
}
