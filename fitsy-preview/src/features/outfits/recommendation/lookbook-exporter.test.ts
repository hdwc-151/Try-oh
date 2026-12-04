import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OutfitRecommendation } from './types'
import { downloadLookbookImage, generateLookbookImageBlob } from './lookbook-exporter'

const mockOutfit: OutfitRecommendation = {
  id: 'rec-test-1',
  slots: {
    tops: {
      id: 'top-1',
      name: 'Áo sơ mi trắng dài tay',
      category: 'tops',
      frontOriginalUrl: '/mock/top.jpg',
      frontProcessedUrl: '/mock/top-cut.png',
      backOriginalUrl: null,
      backProcessedUrl: null,
      createdAt: '',
    },
    bottoms: {
      id: 'bot-1',
      name: 'Quần tây đen dáng suông',
      category: 'bottoms',
      frontOriginalUrl: '/mock/bot.jpg',
      frontProcessedUrl: '/mock/bot-cut.png',
      backOriginalUrl: null,
      backProcessedUrl: null,
      createdAt: '',
    },
    outerwear: {
      id: 'out-1',
      name: 'Áo khoác blazer màu be',
      category: 'outerwear',
      frontOriginalUrl: '/mock/out.jpg',
      frontProcessedUrl: '/mock/out-cut.png',
      backOriginalUrl: null,
      backProcessedUrl: null,
      createdAt: '',
    },
    shoes: {
      id: 'shoe-1',
      name: 'Giày sneaker trắng cổ thấp',
      category: 'shoes',
      frontOriginalUrl: '/mock/shoe.jpg',
      frontProcessedUrl: '/mock/shoe-cut.png',
      backOriginalUrl: null,
      backProcessedUrl: null,
      createdAt: '',
    },
  },
  score: 95,
  title: 'Áo khoác blazer màu be + Áo sơ mi trắng dài tay & Quần tây đen dáng suông',
  explanation: 'Thời tiết 22°C: Tương phản sáng - tối hài hòa, thanh lịch chỉn chu công sở.',
  tags: ['Dễ chịu 🌤️', 'Đi làm 💼', 'Tông trung tính'],
  temperatureBand: 'cool',
  occasion: 'work',
  breakdown: {
    weatherScore: 25,
    colorScore: 25,
    occasionScore: 25,
    layeringScore: 10,
    varietyScore: 10,
  },
}

class MockImage {
  width = 120
  height = 120
  crossOrigin = ''
  private _src = ''
  onload: (() => void) | null = null
  onerror: ((e: any) => void) | null = null

  get src() {
    return this._src
  }
  set src(val: string) {
    this._src = val
    setTimeout(() => {
      if (val.includes('error-image')) {
        this.onerror?.(new Error('Failed to load image'))
      } else {
        this.onload?.()
      }
    }, 0)
  }
}

describe('Lookbook Exporter', () => {
  const originalImage = globalThis.Image

  beforeEach(() => {
    vi.restoreAllMocks()

    // Mock Image class so that onload fires reliably in jsdom
    // @ts-expect-error mock Image constructor
    globalThis.Image = MockImage

    // Mock HTMLCanvasElement and 2D context
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: '',
      shadowColor: '',
      shadowBlur: 0,
      shadowOffsetY: 0,
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      closePath: vi.fn(),
      roundRect: vi.fn(),
      quadraticCurveTo: vi.fn(),
      drawImage: vi.fn(),
    }

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx as unknown as CanvasRenderingContext2D)

    // Mock toBlob
    HTMLCanvasElement.prototype.toBlob = vi.fn(function (callback: (blob: Blob | null) => void) {
      callback(new Blob(['mock-png-data'], { type: 'image/png' }))
    })

    // Mock fetch for image loading
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['mock-img'], { type: 'image/png' }),
    })

    // Mock URL.createObjectURL and revokeObjectURL
    globalThis.URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url')
    globalThis.URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    globalThis.Image = originalImage
    vi.restoreAllMocks()
  })

  it('generates a Lookbook PNG Blob for a 4-slot outfit', async () => {
    const blob = await generateLookbookImageBlob(mockOutfit)
    expect(blob).toBeDefined()
    expect(blob.type).toBe('image/png')
  })

  it('generates a Lookbook PNG Blob for a 2-slot outfit (tops + bottoms only)', async () => {
    const minimalOutfit: OutfitRecommendation = {
      ...mockOutfit,
      slots: {
        tops: mockOutfit.slots.tops,
        bottoms: mockOutfit.slots.bottoms,
      },
    }

    const blob = await generateLookbookImageBlob(minimalOutfit)
    expect(blob).toBeDefined()
    expect(blob.type).toBe('image/png')
  })

  it('handles image loading failure gracefully with fallback rectangle', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Image fetch failed'))

    const outfitWithErrorImg: OutfitRecommendation = {
      ...mockOutfit,
      slots: {
        ...mockOutfit.slots,
        tops: {
          ...mockOutfit.slots.tops!,
          frontOriginalUrl: '/mock/error-image.jpg',
          frontProcessedUrl: '/mock/error-image.png',
        },
      },
    }

    const blob = await generateLookbookImageBlob(outfitWithErrorImg)
    expect(blob).toBeDefined()
  })

  it('initiates download via DOM anchor element in downloadLookbookImage', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const appendSpy = vi.spyOn(document.body, 'appendChild')
    const removeSpy = vi.spyOn(document.body, 'removeChild')

    await downloadLookbookImage(mockOutfit)
    expect(clickSpy).toHaveBeenCalled()
    expect(appendSpy).toHaveBeenCalled()
    expect(removeSpy).toHaveBeenCalled()
  })
})
