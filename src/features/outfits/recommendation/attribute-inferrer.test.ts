import { describe, expect, it } from 'vitest'
import { inferColorFromName } from './attribute-inferrer'

describe('Attribute Inferrer', () => {
  describe('inferColorFromName', () => {
    it('infers neutral and basic colors correctly', () => {
      expect(inferColorFromName('Áo thun trắng basic')).toBe('white')
      expect(inferColorFromName('White cotton t-shirt')).toBe('white')
      expect(inferColorFromName('Đầm lụa màu kem ivory')).toBe('white')

      expect(inferColorFromName('Quần tây đen công sở')).toBe('black')
      expect(inferColorFromName('Black slim fit jeans')).toBe('black')
      expect(inferColorFromName('Áo nỉ màu tối')).toBe('black')

      expect(inferColorFromName('Áo len màu xám ghi')).toBe('gray')
      expect(inferColorFromName('Grey oversize sweater')).toBe('gray')

      expect(inferColorFromName('Quần kaki be nhạt')).toBe('beige')
      expect(inferColorFromName('Beige chino trousers')).toBe('beige')
      expect(inferColorFromName('Váy màu nude')).toBe('beige')

      expect(inferColorFromName('Giày da bò nâu')).toBe('brown')
      expect(inferColorFromName('Caramel leather jacket')).toBe('brown')
    })

    it('prioritizes green over generic blue keywords', () => {
      expect(inferColorFromName('Áo thun xanh lá cây')).toBe('green')
      expect(inferColorFromName('Áo khoác rêu quân đội')).toBe('green')
      expect(inferColorFromName('Olive parka coat')).toBe('green')
    })

    it('infers blue for blue, denim, navy, and generic xanh', () => {
      expect(inferColorFromName('Áo sơ mi xanh dương')).toBe('blue')
      expect(inferColorFromName('Navy blazer')).toBe('blue')
      expect(inferColorFromName('Quần jean denim xanh')).toBe('blue')
      expect(inferColorFromName('Áo thun xanh da trời')).toBe('blue')
      expect(inferColorFromName('Áo sơ mi xanh')).toBe('blue')
    })

    it('infers accent colors correctly', () => {
      expect(inferColorFromName('Áo polo đỏ đô')).toBe('red')
      expect(inferColorFromName('Burgundy red hoodie')).toBe('red')
      expect(inferColorFromName('Váy mận chín')).toBe('red')

      expect(inferColorFromName('Áo len vàng mustard')).toBe('yellow')
      expect(inferColorFromName('Yellow tank top')).toBe('yellow')

      expect(inferColorFromName('Áo croptop hồng pastel')).toBe('pink')
      expect(inferColorFromName('Rose pink cardigan')).toBe('pink')
    })

    it('returns "other" for unknown colors, empty, or non-string inputs', () => {
      expect(inferColorFromName('Áo tím hoa cà')).toBe('other')
      expect(inferColorFromName('')).toBe('other')
      expect(inferColorFromName('   ')).toBe('other')
      // @ts-expect-error test non-string defense
      expect(inferColorFromName(null)).toBe('other')
      // @ts-expect-error test non-string defense
      expect(inferColorFromName(undefined)).toBe('other')
    })
  })
})
