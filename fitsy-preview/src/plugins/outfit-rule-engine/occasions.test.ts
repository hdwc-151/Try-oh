import { describe, expect, it } from 'vitest'
import { STARTER_CLOSET_ITEMS } from '../../features/wardrobe/starterClosetData'
import { evaluateOutfit } from './engine'
import { nextStarterOutfit } from './nextStarterOutfit'
import { occasionAdjustment, occasionGroups, occasionTree } from './occasions'
import type { WardrobeItem } from './types'

const top = STARTER_CLOSET_ITEMS.find(item => item.category === 'top')!
const bottom = STARTER_CLOSET_ITEMS.find(item => item.category === 'bottom')!
function pair(formality: WardrobeItem['formality']) {
  return [top, bottom].map(item => ({ ...item, formality }))
}

describe('cây nhu cầu mặc', () => {
  it('mỗi lá có đường dẫn duy nhất và kế thừa hoặc ghi đè khoảng hợp lệ', () => {
    const ids = occasionGroups.flatMap(group => group.contexts.map(context => context.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const [group, node] of Object.entries(occasionTree)) {
      for (const [key, leaf] of Object.entries(node.contexts)) {
        const [min, max] = 'formality' in leaf ? leaf.formality : node.formality
        expect(min).toBeLessThanOrEqual(max)
        for (const level of [1, 2, 3, 4, 5] as const) {
          expect(occasionAdjustment(pair(level), group + '/' + key)?.penalty)
            .toBe(4 * Math.max(min - level, level - max, 0))
        }
      }
    }
  })

  it('giữ điểm mặc định cho ngữ cảnh trống hoặc không nhận diện', () => {
    for (const occasion of ['', 'future/unknown']) {
      expect(evaluateOutfit(pair(2), { occasion })).toEqual(evaluateOutfit(pair(2)))
    }
  })

  it('cùng bộ đồ linh hoạt khi đi học, giảm điểm vừa đủ khi đi làm hoặc dự tiệc', () => {
    const items = pair(2)
    const score = (occasion: string) => evaluateOutfit(items, { occasion })
    expect(score('everyday/campus').score - score('professional/office').score).toBeCloseTo(4)
    expect(score('everyday/campus').score - score('social/reception').score).toBeCloseTo(8)
    expect(score('social/reception').vetoed).toBe(false)
    expect(score('social/reception').reason).toContain('Dự tiệc trang trọng')
  })

  it('quy tắc loại chung được xét trước nhu cầu mặc', () => {
    const items = pair(3).map(item => ({ ...item, pattern: 'bold' as const }))
    expect(evaluateOutfit(items, { occasion: 'professional/office' })).toEqual(evaluateOutfit(items))
    expect(evaluateOutfit(items).vetoed).toBe(true)
  })

  it('gợi ý dùng cùng ngữ cảnh với điểm hiển thị và giữ đúng món khóa', () => {
    const [casual, trousers] = pair(3)
    const formal = { ...casual, id: 'formal', formality: 4 as const }
    const relaxed = { ...casual, id: 'relaxed', formality: 2 as const }
    const current = [casual, trousers]
    const catalog = [relaxed, formal, trousers]
    expect(nextStarterOutfit(catalog, current, new Set(['bottom']), 'everyday/campus')).toEqual([relaxed, trousers])
    expect(nextStarterOutfit(catalog, current, new Set(['bottom']), 'social/reception')).toEqual([formal, trousers])
  })
})
