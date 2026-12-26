import { describe, expect, it } from 'vitest'
import { resolveOutfitGarments } from './outfit-garments'

const garments = [
  { id: 'shoes', category: 'shoes', name: 'Giày' },
  { id: 'top', category: 'tops', name: 'Áo' },
  { id: 'jeans', category: 'bottoms', name: 'Quần' },
  { id: 'bag', category: 'accessories', name: 'Túi' },
]

describe('resolveOutfitGarments', () => {
  it('trả các món theo thứ tự trên xuống dưới, không lặp', () => {
    const result = resolveOutfitGarments(['bag', 'shoes', 'top', 'jeans', 'top'], garments)
    expect(result.items.map((item) => item.id)).toEqual(['top', 'jeans', 'shoes', 'bag'])
    expect(result.missingCount).toBe(0)
  })

  it('đếm món đã xoá khỏi tủ thay vì hiện', () => {
    const result = resolveOutfitGarments(['top', 'deleted-1', 'deleted-2'], garments)
    expect(result.items.map((item) => item.id)).toEqual(['top'])
    expect(result.missingCount).toBe(2)
  })
})
