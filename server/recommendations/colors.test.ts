import { describe, expect, it } from 'vitest'
import { areAnalogous, areComplementary, colorFamilyOf, colorFamilyOfHex, isOffWhite, lightnessOf, NEUTRAL_FAMILIES } from './colors.js'

describe('colorFamilyOf', () => {
  it('quy tên màu Gemini về họ màu', () => {
    expect(colorFamilyOf('Charcoal Grey')).toBe('gray')
    expect(colorFamilyOf('navy blue')).toBe('navy')
    expect(colorFamilyOf('burgundy')).toBe('red')
    expect(colorFamilyOf('cream')).toBe('beige')
    expect(colorFamilyOf('olive')).toBe('green')
    expect(colorFamilyOf('light blue')).toBe('blue')
  })

  it('đỏ rất nhạt từ ảnh là hồng, đỏ đậm vẫn là đỏ', () => {
    expect(colorFamilyOfHex('#f4c2c2')).toBe('pink')
    expect(colorFamilyOfHex('#c0392b')).toBe('red')
  })

  it('tên lạ trả null', () => {
    expect(colorFamilyOf('xyz')).toBeNull()
    expect(colorFamilyOf('')).toBeNull()
  })
})

describe('đặc tính màu', () => {
  it('nhận ra trắng ngà/kem', () => {
    expect(isOffWhite('ivory')).toBe(true)
    expect(isOffWhite('white')).toBe(false)
  })

  it('độ sáng theo tiền tố và màu tối sẵn', () => {
    expect(lightnessOf('pastel pink')).toBe('light')
    expect(lightnessOf('navy')).toBe('dark')
    expect(lightnessOf('red')).toBe('medium')
  })

  it('màu trung tính gồm đen, trắng, xám, be, navy', () => {
    expect([...NEUTRAL_FAMILIES].sort()).toEqual(['beige', 'black', 'gray', 'navy', 'white'])
  })

  it('quan hệ liền kề và tương phản', () => {
    expect(areAnalogous('blue', 'green')).toBe(true)
    expect(areAnalogous('green', 'blue')).toBe(true)
    expect(areAnalogous('red', 'blue')).toBe(false)
    expect(areComplementary('navy', 'orange')).toBe(true)
    expect(areComplementary('brown', 'blue')).toBe(true)
    expect(areComplementary('red', 'blue')).toBe(false)
  })

  it('không nhầm từ chứa "tan" và coi khaki là be', () => {
    expect(colorFamilyOf('tangerine')).toBe('orange')
    expect(colorFamilyOf('khaki')).toBe('beige')
    expect(colorFamilyOf('tan')).toBe('brown')
  })

  it('nâu nhạt kiểu tan, camel, cognac là màu sáng', () => {
    expect(lightnessOf('tan')).toBe('light')
    expect(lightnessOf('camel')).toBe('light')
    expect(lightnessOf('cognac')).toBe('light')
  })
})
