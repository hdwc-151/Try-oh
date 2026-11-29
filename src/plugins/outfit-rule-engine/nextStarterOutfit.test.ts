import { describe, expect, it } from 'vitest'
import { STARTER_CLOSET_ITEMS } from '../../features/wardrobe/starterClosetData'
import { evaluateOutfit } from './engine'
import { nextStarterOutfit } from './nextStarterOutfit'

describe('gợi ý cho tủ đồ mẫu', () => {
  const tops = STARTER_CLOSET_ITEMS.filter(item => item.category === 'top')
  const bottom = STARTER_CLOSET_ITEMS.find(item => item.category === 'bottom')!
  const choices = tops.filter(top => !evaluateOutfit([top, bottom]).vetoed)
  it('duyệt hết các bộ hợp lệ trước khi lặp và giữ nguyên quần', () => {
    let current = [choices[0], bottom]
    const seen = new Set<string>()
    for (let i = 0; i < choices.length; i++) {
      current = nextStarterOutfit(STARTER_CLOSET_ITEMS, current, new Set(['bottom']))!
      expect(current[1]).toBe(bottom)
      expect(evaluateOutfit(current).vetoed).toBe(false)
      seen.add(current[0].id)
    }
    expect(seen.size).toBe(choices.length)
    expect(current[0]).toBe(choices[0])
  })

  it('loại bộ vi phạm quy tắc và cho phép thoát khỏi bộ đó', () => {
    const boldTop = { ...tops[0], id: 'bold-top', pattern: 'bold' as const }
    const boldBottom = { ...bottom, pattern: 'bold' as const }
    const catalog = [boldTop, tops[0], boldBottom]
    expect(nextStarterOutfit(catalog, [boldTop, boldBottom], new Set(['bottom']))).toEqual([tops[0], boldBottom])
    expect(nextStarterOutfit(catalog, [tops[0], boldBottom], new Set(['bottom']))).toBeUndefined()
  })
})
