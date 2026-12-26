/** Số món mỗi trang trong Tủ đồ; 'all' = hiện hết món của tab trên một trang. */
export const WARDROBE_PAGE_SIZES = [10, 20, 50, 'all'] as const
export type WardrobePageSize = (typeof WARDROBE_PAGE_SIZES)[number]
export const DEFAULT_WARDROBE_PAGE_SIZE: WardrobePageSize = 20

export function parseWardrobePageSize(value: unknown): WardrobePageSize {
  if (value === 'all') return 'all'
  const number = Number(value)
  return WARDROBE_PAGE_SIZES.find((size) => size === number) ?? DEFAULT_WARDROBE_PAGE_SIZE
}

export function wardrobePageCount(total: number, size: WardrobePageSize): number {
  return size === 'all' ? 1 : Math.max(1, Math.ceil(total / size))
}

/** Trang hợp lệ (1..số trang): danh sách ngắn lại sau khi xoá món hay đổi tab thì không rơi vào trang trống. */
export function clampWardrobePage(page: number, total: number, size: WardrobePageSize): number {
  return Math.min(Math.max(1, page), wardrobePageCount(total, size))
}

export function wardrobePageSlice<T>(items: readonly T[], page: number, size: WardrobePageSize): T[] {
  if (size === 'all') return [...items]
  const current = clampWardrobePage(page, items.length, size)
  return items.slice((current - 1) * size, current * size)
}

/**
 * Các nút số trang: luôn có trang đầu, trang cuối và hai trang quanh trang hiện tại; chỗ bị lược bỏ
 * thành 'gap' (hiện dấu …). Ví dụ trang 6/12: 1 … 5 6 7 … 12.
 */
export function wardrobePageButtons(page: number, count: number): Array<number | 'gap'> {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1)
  const pages = new Set([1, count, page - 1, page, page + 1])
  const sorted = [...pages].filter((value) => value >= 1 && value <= count).sort((a, b) => a - b)
  const result: Array<number | 'gap'> = []
  for (const value of sorted) {
    const previous = result[result.length - 1]
    if (typeof previous === 'number' && value - previous > 1) result.push('gap')
    result.push(value)
  }
  return result
}
