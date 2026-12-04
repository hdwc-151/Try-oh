import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { GarmentExtractorService } from './garment-extractor.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { matchGarments } from '../closet-search/match.js'

const makePhoto = async () => {
  const patches = Array.from({ length: 4 }, (_, index) => ({
    input: { create: { width: 100, height: 100, channels: 3 as const, background: ['#ff0000', '#0000ff', '#00ff00', '#ff00ff'][index]! } },
    left: index % 2 * 100,
    top: Math.floor(index / 2) * 100,
  }))
  return sharp({ create: { width: 200, height: 200, channels: 3, background: '#ffffff' } })
    .composite(patches).png().toBuffer()
}

function testStorage() {
  const files: Buffer[] = []
  const storage: ImageStorage = {
    async save(bytes) { files.push(bytes); return String(files.length) },
    publicUrl: key => '/uploads/' + key,
    read: vi.fn(),
    delete: vi.fn(),
  }
  return { files, storage }
}

function visionResponse(items: unknown[]) {
  return Response.json({ choices: [{ message: { content: JSON.stringify({ items }) } }] })
}

describe('Wardrobe photo crop pipeline', () => {
  it('saves distinct regions of the original, including different items in the same category', async () => {
    const { storage, files } = testStorage()
    const shirt = { category: 'tops', name: 'Shirt', box_2d: [20, 20, 480, 480], attributes: { itemType: 'shirt', tags: ['cotton', 'work', 'work', 'wrong'] } }
    const fetchImpl = vi.fn(async () => visionResponse([
      shirt, shirt,
      { category: 'hoodie', name: 'Hoodie', box: [0.02, 0.52, 0.48, 0.98] },
      { category: 'jeans', name: 'Jeans', box_2d: [520, 20, 980, 480] },
      { category: 'accessories', name: 'Watch' },
    ]))
    const extractor = new GarmentExtractorService(storage, { openrouterApiKey: 'test', visionModel: 'vision', fetchImpl })
    const report = await extractor.extractWithReport(await makePhoto(), 'image/png', 'tops', { output: 'crop', language: 'en' })
    expect(report.items.map(item => item.name)).toEqual(['Shirt', 'Hoodie', 'Jeans'])
    expect(report.failed).toEqual([{ category: 'accessories', name: 'Watch', reason: 'failed' }])
    expect(report.items.every(item => !item.isAiGenerated)).toBe(true)
    const setId = report.items[0]?.attributes.setId
    expect(setId).toBeTruthy()
    expect(report.items.every(item => item.attributes.setId === setId)).toBe(true)
    expect(report.items[0]?.attributes).toMatchObject({ itemType: 'shirt', tags: ['cotton', 'work'] })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const seenColors = await Promise.all(files.map(async (bytes) => [...(await sharp(bytes).raw().toBuffer()).subarray(0, 3)]))
    expect(seenColors).toEqual([[255, 0, 0], [0, 0, 255], [0, 255, 0]])
    expect(matchGarments(report.items, '襯衫 棉').map(item => item.name)).toEqual(['Shirt'])
  })

  it('reports an outage separately and saves an explicitly selected original without contacting vision', async () => {
    const { storage, files } = testStorage()
    const fetchImpl = vi.fn(async () => new Response('unavailable', { status: 503 }))
    const extractor = new GarmentExtractorService(storage, { openrouterApiKey: 'test', visionModel: 'vision', fetchImpl })
    const photo = await makePhoto()
    await expect(extractor.extractWithReport(photo, 'image/png', 'tops', { output: 'crop' }))
      .rejects.toMatchObject({ code: 'provider_unavailable' })
    const original = await extractor.extractWithReport(photo, 'image/png', 'onepiece', {
      output: 'original', single: true, itemType: 'ao-dai', language: 'zh-Hant',
    })
    expect(original.items[0]).toMatchObject({ name: '越南奧黛', isAiGenerated: false, attributes: { itemType: 'ao-dai', source: 'user' } })
    expect(files).toEqual([photo])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
