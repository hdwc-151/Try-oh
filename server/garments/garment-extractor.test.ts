import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import type { ImageStorage } from '../storage/image-storage.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { GarmentExtractorService, cropGarmentBox, normalizeGarmentCategory, reasoningParam } from './garment-extractor.js'

const samplePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// Ảnh PNG 4×4 pixel hợp lệ để Sharp có thể decode (dùng trong test FLUX response)
const validPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNImXYCjhiI4wAA1VIcIVirmxwAAAAASUVORK5CYII=', 'base64')

const createMockStorage = () => {
  let counter = 0
  return {
    save: vi.fn(async () => `extracted_${++counter}.png`),
    read: vi.fn(async () => ({ buffer: samplePng, mimeType: 'image/png' })),
    delete: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `/uploads/${key}`),
  } satisfies ImageStorage
}

describe('GarmentExtractorService', () => {
  it('ở chế độ mock, trả về món đồ studio mock ngay lập tức', async () => {
    const storage = createMockStorage()
    const extractor = new GarmentExtractorService(storage, { isMock: true })

    const result = await extractor.extractAndGenerate(samplePng, 'image/png', 'tops')

    expect(result).toHaveLength(1)
    expect(result[0]!.category).toBe('tops')
    expect(result[0]!.name).toContain('Áo trong')
    expect(result[0]!.studioImageUrl).toContain('/uploads/extracted_1.png')
    expect(result[0]!.isAiGenerated).toBe(true)
  })

  it('gọi FLUX qua OpenRouter và lưu ảnh studio khi có API key', async () => {
    const storage = createMockStorage()

    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('openrouter.ai/api/v1/images')) {
        const body = JSON.parse(String(init?.body)) as {
          model: string
          prompt: string
          input_references: Array<{ image_url: { url: string } }>
        }
        expect(body.model).toBe('black-forest-labs/flux-3-image-klein')
        expect(body.input_references[0]!.image_url.url).toContain('data:image/png;base64,')
        return new Response(
          JSON.stringify({
            data: [{ b64_json: validPng.toString('base64') }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      fetchImpl,
    })

    // Chế độ 1 món: không có model vision vẫn tách đúng loại đã chọn (tách cả bộ thì báo not_detected).
    const result = await extractor.extractAndGenerate(samplePng, 'image/png', 'tops', { single: true })

    expect(result.length).toBeGreaterThanOrEqual(1)
    expect(result[0]!.studioImageUrl).toContain('/uploads/extracted_1.png')
    expect(result[0]!.isAiGenerated).toBe(true)
    expect(result[0]!.category).toBe('tops')
    // Ảnh studio lưu dạng WebP (nhỏ hơn PNG nhiều lần, vẫn giữ nền trong suốt).
    const [stored, mimeType] = storage.save.mock.calls.at(-1) as unknown as [Buffer, string]
    expect(mimeType).toBe('image/webp')
    expect((await sharp(stored).metadata()).format).toBe('webp')
  })

  it('luồng "Thêm 1 món" vẽ ảnh sản phẩm qua Vilao /images/edits khi có model Vilao; tách outfit vẫn dùng FLUX', async () => {
    const calls: string[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      calls.push(url)
      if (url === 'https://api.vilao.ai/v1/images/edits') {
        expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-vilao-key')
        const form = init?.body as FormData
        expect(form.get('model')).toBe('dw/xai/grok-imagine-image')
        expect(form.get('size')).toBe('1:1')
        expect(String(form.get('prompt'))).toContain('white')
        expect(form.get('image')).toBeInstanceOf(Blob)
        return Response.json({ data: [{ b64_json: validPng.toString('base64') }] })
      }
      if (url.includes('openrouter.ai/api/v1/images')) {
        expect(JSON.parse(String(init?.body)).model).toBe('black-forest-labs/flux-3-image-klein')
        return Response.json({ data: [{ b64_json: validPng.toString('base64') }] })
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch
    const extractor = new GarmentExtractorService(createMockStorage(), {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      vilaoApiKey: 'test-vilao-key',
      vilaoSingleItemImageModel: 'dw/xai/grok-imagine-image',
      fetchImpl,
    })

    const single = await extractor.extractWithReport(samplePng, 'image/png', 'tops', { single: true })
    expect(single.items).toHaveLength(1)
    expect(calls).toEqual(['https://api.vilao.ai/v1/images/edits'])

    calls.length = 0
    const outfit = await extractor.extractWithReport(samplePng, 'image/png', 'tops', { extractOutfit: false, extractAccessories: false })
    expect(outfit.items).toHaveLength(1)
    expect(calls.every((url) => url.includes('openrouter.ai/api/v1/images'))).toBe(true)
  })

  it('FLUX lỗi thì bỏ món đó (không lưu ảnh cắt thô) và báo trong danh sách failed', async () => {
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async () => {
      return new Response('Service Unavailable', { status: 503 })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      fetchImpl,
    })
    extractor.retryDelay = async () => undefined

    const report = await extractor.extractWithReport(samplePng, 'image/png', 'bottoms', { extractOutfit: false })

    expect(report.items).toHaveLength(0)
    expect(report.failed).toEqual([{ category: 'bottoms', name: 'Quần', reason: 'failed' }])
    expect(storage.save).not.toHaveBeenCalled()
    // 503 là lỗi tạm thời: thử lại đúng một lần.
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('thử lại một lần khi FLUX lỗi tạm thời rồi lưu ảnh khi thành công', async () => {
    const storage = createMockStorage()
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      if (calls === 1) return new Response('Bad gateway', { status: 502 })
      return new Response(JSON.stringify({ data: [{ b64_json: validPng.toString('base64') }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      fetchImpl,
    })
    extractor.retryDelay = async () => undefined

    const report = await extractor.extractWithReport(samplePng, 'image/png', 'tops', { extractOutfit: false })

    expect(report.items).toHaveLength(1)
    expect(report.items[0]!.isAiGenerated).toBe(true)
    expect(report.failed).toHaveLength(0)
  })

  it('ảnh tham chiếu bị kiểm duyệt chặn (403) thì vẽ lại flat-lay chỉ từ mô tả', async () => {
    const storage = createMockStorage()
    const bodies: Array<{ prompt: string; input_references?: unknown }> = []
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { prompt: string; input_references?: unknown }
      bodies.push(body)
      if (body.input_references) {
        return new Response(JSON.stringify({ error: { message: 'Input was flagged', metadata: { reasons: ['sexual'] } } }), { status: 403 })
      }
      return new Response(JSON.stringify({ data: [{ b64_json: validPng.toString('base64') }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      fetchImpl,
    })
    extractor.retryDelay = async () => undefined

    const report = await extractor.extractWithReport(samplePng, 'image/png', 'accessories', { extractOutfit: false })

    expect(report.items).toHaveLength(1)
    expect(report.failed).toHaveLength(0)
    // Lần 1 có ảnh tham chiếu (bị chặn, không thử lại); lần 2 chỉ có mô tả.
    expect(bodies).toHaveLength(2)
    expect(bodies[1]!.input_references).toBeUndefined()
    expect(bodies[1]!.prompt).not.toContain('reference image')
  })

  it('chế độ single chỉ tách đúng 1 món thuộc loại đã chọn dù ảnh lộ nhiều món', async () => {
    const storage = createMockStorage()
    const imagePrompts: string[] = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes('/chat/completions')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ items: [
            { category: 'tops', name: 'Áo sơ mi trắng', description: 'white shirt', box_2d: [100, 100, 500, 900] },
            { category: 'bottoms', name: 'Quần jean xanh', description: 'blue jeans', box_2d: [500, 100, 950, 900] },
            { category: 'shoes', name: 'Giày trắng', description: 'white sneakers', box_2d: [900, 100, 1000, 900] },
          ] }) } }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      imagePrompts.push((JSON.parse(String(init?.body)) as { prompt: string }).prompt)
      return new Response(JSON.stringify({ data: [{ b64_json: validPng.toString('base64') }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      visionModel: 'test-vision',
      fetchImpl,
    })

    const report = await extractor.extractWithReport(validPng, 'image/png', 'bottoms', { single: true, maxItems: 1 })

    expect(report.items).toHaveLength(1)
    expect(report.items[0]!.category).toBe('bottoms')
    expect(report.items[0]!.name).toBe('Quần jean xanh')
    expect(imagePrompts).toHaveLength(1)
    expect(imagePrompts[0]).toContain('blue jeans')
    // FLUX nhận tên tiếng Anh, không nhận tên tiếng Việt.
    expect(imagePrompts[0]).not.toContain('Quần jean xanh')
  })

  const singleWithVision = (items: unknown[]) => {
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      if (String(input).includes('/chat/completions')) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ items }) } }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(JSON.stringify({ data: [{ b64_json: validPng.toString('base64') }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as unknown as typeof fetch
    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      visionModel: 'test-vision',
      fetchImpl,
    })
    return { extractor, fetchImpl }
  }

  it('chế độ single chỉ thấy món khác loại thì báo not_detected, không vẽ món mặc định', async () => {
    const { extractor, fetchImpl } = singleWithVision([{ category: 'shoes', name: 'Giày', description: 'shoes' }])

    const report = await extractor.extractWithReport(validPng, 'image/png', 'tops', { single: true })

    expect(report.items).toHaveLength(0)
    expect(report.failed).toEqual([expect.objectContaining({ category: 'tops', reason: 'not_detected' })])
    // Chỉ gọi model vision, không gọi FLUX.
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('chế độ single với ảnh không có đồ (model trả rỗng) thì báo not_detected', async () => {
    const { extractor, fetchImpl } = singleWithVision([])

    const report = await extractor.extractWithReport(validPng, 'image/png', 'tops', { single: true })

    expect(report.items).toHaveLength(0)
    expect(report.failed).toEqual([expect.objectContaining({ reason: 'not_detected' })])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('chế độ single nhận loại gần (chọn Áo, model thấy áo khoác) và giữ loại người dùng chọn', async () => {
    const { extractor } = singleWithVision([{ category: 'outerwear', name: 'Áo khoác bò', description: 'denim jacket', box_2d: [100, 100, 800, 900] }])

    const report = await extractor.extractWithReport(validPng, 'image/png', 'tops', { single: true })

    expect(report.items).toHaveLength(1)
    expect(report.items[0]!.category).toBe('tops')
    expect(report.items[0]!.name).toBe('Áo khoác bò')
  })

  it('chế độ single mà model vision lỗi (HTTP 500 / JSON hỏng) thì dừng để hoàn lượt, không vẽ cả ảnh', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const visionResponse of [
      () => new Response('Internal error', { status: 500 }),
      () => new Response(JSON.stringify({ choices: [{ message: { content: 'không phải JSON' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }),
    ]) {
      const storage = createMockStorage()
      const fetchImpl = vi.fn(async (input: string | URL | Request) => {
        if (String(input).includes('/chat/completions')) return visionResponse()
        return new Response(JSON.stringify({ data: [{ b64_json: validPng.toString('base64') }] }), { status: 200, headers: { 'content-type': 'application/json' } })
      }) as unknown as typeof fetch
      const extractor = new GarmentExtractorService(storage, {
        openrouterApiKey: 'test-or-key',
        fluxModel: 'black-forest-labs/flux-3-image-klein',
        visionModel: 'test-vision',
        fetchImpl,
      })

      await expect(extractor.extractWithReport(validPng, 'image/png', 'tops', { single: true }))
        .rejects.toMatchObject({ code: 'provider_unavailable', statusCode: 503 })
      // Chỉ gọi model vision, không gọi FLUX.
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
    vi.restoreAllMocks()
  })

  it('key OpenRouter hết hạn mức (403 Key limit exceeded) thì dừng cả lượt, không coi là bị kiểm duyệt', async () => {
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      error: { message: 'Key limit exceeded (total limit). $0.60 of $0.60 used; does not reset.' },
    }), { status: 403 })) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      fetchImpl,
    })

    await expect(extractor.extractWithReport(samplePng, 'image/png', 'tops', { single: true }))
      .rejects.toMatchObject({ code: 'provider_unavailable', statusCode: 503 })
    // Không gọi lại lần "vẽ từ mô tả" vì đây không phải lỗi kiểm duyệt.
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('chạm trần chi phí giữa chừng thì dừng cả lượt và giao lại món đã vẽ để xoá ảnh', async () => {
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async (input: string | URL | Request) => new Response(JSON.stringify(String(input).includes('/images')
      ? { data: [{ b64_json: validPng.toString('base64') }] }
      : { choices: [{ message: { content: JSON.stringify({ items: [
        { category: 'tops', name_vi: 'Áo thun trắng', name_en: 'White tee', description: 'White cotton t-shirt.' },
        { category: 'bottoms', name_vi: 'Quần jean xanh', name_en: 'Blue jeans', description: 'Blue denim jeans.' },
      ] }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
    let calls = 0
    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      visionModel: 'test-vision',
      fetchImpl,
      // Nhận diện + ảnh đầu tiên được phép, ảnh thứ hai chạm trần.
      spendingCeiling: async () => { if (++calls > 2) throw new ImageProviderError('quota_exceeded', 429, 'Hết trần.') },
    })
    const abandoned: string[] = []
    await expect(extractor.extractWithReport(validPng, 'image/png', 'tops', { onAbandoned: (items) => abandoned.push(...items.map((item) => item.studioImageUrl)) }))
      .rejects.toMatchObject({ statusCode: 429 })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(abandoned).toEqual(['/uploads/extracted_1.png'])
  })

  it('tách cả bộ mà không nhận ra món nào thì báo not_detected, không bịa món', async () => {
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ items: [] }) } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      visionModel: 'test-vision',
      fetchImpl,
    })

    const report = await extractor.extractWithReport(validPng, 'image/png', 'tops')

    expect(report.items).toHaveLength(0)
    expect(report.failed).toEqual([{ category: 'tops', name: 'Món đồ trong ảnh', reason: 'not_detected' }])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('tách cả bộ mà model vision lỗi thì báo thử lại (503, hoàn lượt), không báo nhầm là ảnh không có đồ', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async () => new Response('Bad gateway', { status: 502 })) as unknown as typeof fetch
    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      visionModel: 'test-vision',
      fetchImpl,
    })

    await expect(extractor.extractWithReport(validPng, 'image/png', 'tops'))
      .rejects.toMatchObject({ code: 'provider_unavailable', statusCode: 503 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('quy nhãn lạ của model vision (kimono, hakama, obi, dress) về đúng loại của app', () => {
    expect(normalizeGarmentCategory('kimono')).toBe('onepiece')
    expect(normalizeGarmentCategory('Dress')).toBe('onepiece')
    expect(normalizeGarmentCategory('hakama')).toBe('bottoms')
    expect(normalizeGarmentCategory('obi')).toBe('accessories')
    expect(normalizeGarmentCategory('geta')).toBe('shoes')
    expect(normalizeGarmentCategory('haori')).toBe('outerwear')
    expect(normalizeGarmentCategory('spaceship')).toBeNull()
  })

  it('vẽ từ mô tả cũng bị chặn thì báo moderated', async () => {
    const storage = createMockStorage()
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'flagged' } }), { status: 403 })) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'black-forest-labs/flux-3-image-klein',
      fetchImpl,
    })
    extractor.retryDelay = async () => undefined

    const report = await extractor.extractWithReport(samplePng, 'image/png', 'tops', { extractOutfit: false })

    expect(report.items).toHaveLength(0)
    expect(report.failed).toEqual([{ category: 'tops', name: 'Áo trong', reason: 'moderated' }])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('khi bật extractOutfit, chỉ bóc tách đúng 2 món đồ khác biệt và không sinh món trùng lặp', async () => {
    const storage = createMockStorage()

    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [{ b64_json: validPng.toString('base64') }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'test-flux-model',
      fetchImpl,
    })

    const result = await extractor.extractAndGenerate(samplePng, 'image/png', 'tops', { extractOutfit: true })

    expect(result).toHaveLength(2)
    expect(result[0]!.category).toBe('tops')
    expect(result[1]!.category).toBe('bottoms')
    expect(result[0]!.category).not.toBe(result[1]!.category)
  })

  it('tự động nhận diện qua Vision AI khi ảnh chỉ có 1 món đồ: chỉ gọi FLUX 1 lần duy nhất', async () => {
    const storage = createMockStorage()
    let fluxCallsCount = 0

    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('openrouter.ai/api/v1/chat/completions')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    items: [
                      {
                        category: 'tops',
                        name: 'Áo cộc tay trắng',
                        description: 'white cotton oversized t-shirt',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.includes('openrouter.ai/api/v1/images')) {
        fluxCallsCount++
        return new Response(
          JSON.stringify({
            data: [{ b64_json: validPng.toString('base64') }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'test-flux-model',
      visionModel: 'test-vision-model',
      fetchImpl,
    })

    const result = await extractor.extractAndGenerate(samplePng, 'image/png', 'tops')

    expect(result).toHaveLength(1)
    expect(fluxCallsCount).toBe(1)
    expect(result[0]!.name).toBe('Áo cộc tay trắng')
    expect(result[0]!.category).toBe('tops')
  })

  it('tự động nhận diện set đồ gồm áo, quần và vòng cổ: không trùng lặp và đưa đồ chính lên đầu', async () => {
    const storage = createMockStorage()
    let fluxCallsCount = 0

    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('openrouter.ai/api/v1/chat/completions')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    items: [
                      {
                        category: 'bottoms',
                        name: 'Quần short be',
                        description: 'beige casual shorts',
                      },
                      {
                        category: 'tops',
                        name: 'Áo thun cộc tay',
                        description: 'cream t-shirt',
                      },
                      {
                        category: 'accessories',
                        name: 'Dây chuyền bạc',
                        description: 'silver chain necklace',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      if (url.includes('openrouter.ai/api/v1/images')) {
        fluxCallsCount++
        return new Response(
          JSON.stringify({
            data: [{ b64_json: validPng.toString('base64') }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }

      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch

    const extractor = new GarmentExtractorService(storage, {
      openrouterApiKey: 'test-or-key',
      fluxModel: 'test-flux-model',
      visionModel: 'test-vision-model',
      fetchImpl,
    })

    // defaultCategory là 'tops', kết quả phải đưa 'tops' lên vị trí đầu tiên
    const result = await extractor.extractAndGenerate(samplePng, 'image/png', 'tops')

    expect(result).toHaveLength(3)
    expect(fluxCallsCount).toBe(3)
    // Món đồ chính phải là tops
    expect(result[0]!.category).toBe('tops')
    expect(result[0]!.name).toBe('Áo thun cộc tay')
    // Các món còn lại không trùng
    const categories = result.map((r) => r.category)
    expect(new Set(categories).size).toBe(3)
  })

  it('cropGarmentBox cắt đúng vùng ảnh bounding box của món đồ', async () => {
    const originalBuf = await sharp({
      create: {
        width: 200,
        height: 200,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    }).png().toBuffer()

    const cropped = await cropGarmentBox(originalBuf, [100, 100, 500, 500])
    const meta = await sharp(cropped).metadata()
    expect(meta.width).toBeGreaterThan(0)
    expect(meta.height).toBeGreaterThan(0)
  })
})

describe('GarmentExtractorService.analyzeGarments', () => {
  const tagger = (content: unknown) => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
    const extractor = new GarmentExtractorService({} as ImageStorage, {
      openrouterApiKey: 'test-or-key',
      visionModel: 'test-vision',
      taggingModel: 'test-tagger',
      taggingReasoning: 'minimal',
      fetchImpl,
    })
    return { extractor, fetchImpl }
  }
  const input = (category: 'tops' | 'shoes', fields: Array<'styles' | 'fit'> = ['styles', 'fit']) =>
    ({ buffer: Buffer.from('img'), mimeType: 'image/webp', category, fields })

  it('một lần gọi cho nhiều ảnh, dùng model chấm riêng, chỉ hỏi trường cần và ghép kết quả theo index', async () => {
    const { extractor, fetchImpl } = tagger({ items: [
      { index: 2, attributes: { styles: ['sport'] } },
      { index: 1, attributes: { styles: ['office'], fit: 'loose' } },
    ] })
    const results = await extractor.analyzeGarments([input('tops'), input('shoes')])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1].body))
    expect(body.model).toBe('test-tagger')
    expect(body.reasoning).toEqual({ effort: 'minimal', exclude: true })
    expect(body.messages[0].content).toContain('"fit"')
    expect(body.messages[0].content).not.toContain('"material"')
    expect(body.messages[1].content.filter((part: { type: string }) => part.type === 'image_url')).toHaveLength(2)
    expect(results[0]).toMatchObject({ styles: ['office'], fit: 'loose', source: 'vision' })
    expect(results[1]).toMatchObject({ styles: ['sport'], coverage: ['feet'] })
  })

  it('model thiếu món nào thì món đó null; JSON hỏng thì tất cả null', async () => {
    expect(await tagger({ items: [{ index: 1, attributes: { styles: ['casual'] } }] }).extractor.analyzeGarments([input('tops'), input('tops')]))
      .toEqual([expect.objectContaining({ styles: ['casual'] }), null])
    const broken = tagger('not json')
    expect(await broken.extractor.analyzeGarments([input('tops')])).toEqual([null])
  })
})

describe('reasoningParam', () => {
  it('đổi mức cấu hình thành tham số OpenRouter; trống hoặc lạ thì không gửi', () => {
    expect(reasoningParam('none')).toEqual({ enabled: false, exclude: true })
    expect(reasoningParam(' LOW ')).toEqual({ effort: 'low', exclude: true })
    expect(reasoningParam('')).toBeUndefined()
    expect(reasoningParam('turbo')).toBeUndefined()
    expect(reasoningParam(undefined)).toBeUndefined()
  })
})

describe('buildFlatlayPrompt', () => {
  it('dùng tên tiếng Anh, giữ đúng chi tiết món và nền trắng', async () => {
    const { buildFlatlayPrompt } = await import('./garment-extractor.js')
    const prompt = buildFlatlayPrompt({ category: 'tops', name: 'Áo thun trắng', names: { vi: 'Áo thun trắng', en: 'White t-shirt' }, description: 'white cotton t-shirt with a black "NYC" print across the chest.' })
    expect(prompt).toContain('a single White t-shirt: white cotton t-shirt with a black "NYC" print across the chest.')
    expect(prompt).toContain('Recreate this exact White t-shirt from the reference photo')
    expect(prompt).toContain('pure white background')
    expect(prompt).not.toContain('Áo thun')
  })

  it('đồ theo đôi vẽ đủ một đôi; không ảnh tham chiếu thì không nhắc tới ảnh tham chiếu', async () => {
    const { buildFlatlayPrompt } = await import('./garment-extractor.js')
    const prompt = buildFlatlayPrompt({ category: 'shoes', name: 'Giày trắng', description: 'white leather sneakers' }, true)
    expect(prompt).toContain('one matching pair of Shoes')
    expect(prompt).not.toMatch(/reference/i)
  })
})
