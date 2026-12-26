import { describe, expect, it } from 'vitest'
import { buildTryOnPrompt } from './try-on-prompt.js'

const base = { garmentCount: 1, garments: [{ name: 'Áo thun', category: 'tops' }] }

describe('buildTryOnPrompt – background', () => {
  it('mặc định dùng nền studio xám trơn', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false })
    expect(prompt).toContain('Plain light-gray studio background')
    expect(prompt).not.toContain('Keep the original background')
  })

  it('ảnh sau cũng dùng nền studio', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage: true })
    expect(prompt).toContain('Plain light-gray studio background')
  })
})

describe('buildTryOnPrompt – footwear', () => {
  it('asks for a matching pair of shoes on both feet', () => {
    const prompt = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments: [{ name: 'Sandal quai mảnh', category: 'shoes' }] })
    expect(prompt).toContain('both feet, worn as one matching left-and-right pair')
    expect(prompt).toContain('Never show a single shoe')
  })

  it('chỉ thêm dòng ảnh shop khi có món từ bài KOC', () => {
    const plain = buildTryOnPrompt({ angle: 'front', garmentCount: 1, hasReferenceImage: false, garments: [{ name: 'Áo thun', category: 'tops' }] })
    expect(plain).not.toMatch(/shop product photo/)
    const remix = buildTryOnPrompt({
      angle: 'front',
      garmentCount: 2,
      hasReferenceImage: false,
      garments: [{ name: 'Áo thun', category: 'tops' }, { name: 'Chân váy xếp ly', category: 'unknown', shopPhoto: true }],
    })
    expect(remix.match(/Source: shop product photo/g)).toHaveLength(1)
    expect(remix).toMatch(/never copy the model's face/)
  })
})

describe('buildTryOnPrompt – ảnh đầu vào và thay đồ', () => {
  it('góc sau: ảnh 1 là ảnh góc trước, ảnh gốc nằm cuối', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage: true, hasOriginalPersonImage: true })
    expect(prompt).toContain('Image 1: the previously generated FRONT view')
    expect(prompt).toContain('Image 3 (last): the original photo of the person')
    expect(prompt).not.toContain('FINAL INPUT IMAGE')
  })

  it('góc trước: món thay đúng phần đồ tương ứng, có mô tả từ thuộc tính', () => {
    const prompt = buildTryOnPrompt({
      angle: 'front',
      hasReferenceImage: false,
      garmentCount: 2,
      garments: [{ name: 'Striped shirt', category: 'tops', details: 'shirt; colors navy, white' }, { name: 'Jeans', category: 'bottoms' }],
    })
    expect(prompt).toContain('Images 2 to 3: Garment References 1 to 2')
    expect(prompt).toContain('OUTFIT REPLACEMENT')
    expect(prompt).toContain('Details: shirt; colors navy, white')
  })
})

describe('buildTryOnPrompt – giữ dáng và khung hình', () => {
  it('giữ dáng: giữ khung hình ảnh gốc, không bắt toàn thân, phần dáng đứng ngay sau TASK', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false, preservePose: true })
    expect(prompt).not.toContain('Full body visible from head to feet')
    expect(prompt).toContain('Never zoom out or redraw the body to fit more of it in, except in the footwear case')
    expect(prompt.indexOf('POSE & FRAMING')).toBeLessThan(prompt.indexOf('SOURCE PRIORITY'))
  })

  it('tắt giữ dáng: vẫn yêu cầu toàn thân', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false, preservePose: false })
    expect(prompt).toContain('Full body visible from head to feet')
  })

  it('đồ cầm tay và cảnh nền không làm đổi sang dáng mặc định; tay giữ nguyên chỗ khi bỏ đồ', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false, preservePose: true })
    expect(prompt).not.toContain('posed on or with any object')
    expect(prompt).toContain('does NOT apply to things held in the hands')
    expect(prompt).toContain('never move the arm because an object was removed')
  })

  it.each([['front', false], ['back', true]] as const)('góc %s: xoá trọn đạo cụ cầm tay chống xuống đất, không để sót mảnh', (angle, hasReferenceImage) => {
    const prompt = buildTryOnPrompt({ ...base, angle, hasReferenceImage, preservePose: true })
    expect(prompt).toContain("even when the object's tip rests on the ground")
    expect(prompt).toContain('Remove a held object COMPLETELY')
    expect(prompt).toContain("No leftover piece of any object from the person's photo")
  })

  it('có giày mà ảnh gốc không thấy chân: chỉ lùi máy vừa đủ, chân theo tỉ lệ người thật', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'front', hasReferenceImage: false, preservePose: true })
    expect(prompt).toContain('FOOTWEAR EXCEPTION')
    expect(prompt).toContain('zoom out only as much as needed')
    expect(prompt).toContain('7 to 7.5 head-heights')
  })

  it('phụ kiện nhỏ đeo trên người, không cầm tay; kẹp tóc thay kẹp tóc cũ', () => {
    const prompt = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments: [{ name: 'Kẹp tóc nơ vàng', category: 'accessories' }] })
    expect(prompt).toContain('Placement hint: hair, worn in the hair (never held in a hand)')
    expect(prompt).toContain('never held in a hand or floating')
    expect(prompt).toContain("replaces the person's own hair clip, bow or headband")
  })

  it('góc sau giữ dáng: cùng khung với ảnh góc trước', () => {
    const prompt = buildTryOnPrompt({ ...base, angle: 'back', hasReferenceImage: true, preservePose: true })
    expect(prompt).toContain('same camera distance, framing and crop as IMAGE 1')
    expect(prompt).not.toContain('full body visible from head to feet')
  })
})

describe('buildTryOnPrompt – placement hint khớp nguyên từ', () => {
  it.each([
    ['String top', 'tops', 'upper body / torso'],
    ['Tie-dye shirt', 'tops', 'upper body / torso'],
    ['Capri pants', 'bottoms', 'lower body'],
    ['Áo phối với ren', 'tops', 'upper body / torso'],
    ['Silver rings', 'accessories', 'fingers'],
    ['Silk tie', 'accessories', 'neck / collar area'],
    ['Leather handbag', 'accessories', 'hand, forearm, shoulder, or torso'],
    ['Mũ len', 'accessories', 'head'],
    ['Vớ cổ cao', 'accessories', 'both feet / ankles'],
  ])('%s → %s', (name, category, hint) => {
    const prompt = buildTryOnPrompt({ angle: 'front', hasReferenceImage: false, garmentCount: 1, garments: [{ name, category }] })
    expect(prompt).toContain(`Placement hint: ${hint}`)
  })
})

describe('describeGarmentAttributes', () => {
  it('bỏ qua thuộc tính chỉ suy từ loại', async () => {
    const { describeGarmentAttributes } = await import('./try-on-prompt.js')
    const { sanitizeGarmentAttributes } = await import('../garments/garment-attributes.js')
    expect(describeGarmentAttributes(sanitizeGarmentAttributes(null, 'tops', 'inferred'))).toBeUndefined()
    const vision = sanitizeGarmentAttributes({ colors: ['navy'], pattern: 'striped', subType: 't_shirt', length: 'crop' }, 'tops', 'vision')
    expect(describeGarmentAttributes(vision)).toBe('t shirt; colors navy; striped pattern; crop length')
  })
})
