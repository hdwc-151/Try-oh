import { afterEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import type { ImageStorage } from '../storage/image-storage.js'
import type { ImageProvider } from './image-provider.js'
import { PlanRoutedImageProvider } from './plan-routed-image-provider.js'
import { VilaoImageProvider } from './vilao-image-provider.js'
import { vilaoSizes } from './vilao-size.js'

const pngBytes = await sharp({
  create: { width: 30, height: 40, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
}).png().toBuffer()

const createStorage = () => ({
  save: vi.fn(async () => 'generated.png'),
  read: vi.fn(async () => ({ buffer: pngBytes, mimeType: 'image/png' })),
  delete: vi.fn(async () => undefined),
  publicUrl: vi.fn((key: string) => `/uploads/${key}`),
}) satisfies ImageStorage

const setup = (response: () => Response) => {
  const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => response())
  const provider = new VilaoImageProvider({
    apiKey: 'test-key',
    model: 'dw/xai/grok-imagine-image~r2',
    baseUrl: 'http://127.0.0.1:8787',
    outputStorage: createStorage(),
    fetchImpl: fetchImpl as unknown as typeof fetch,
  })
  return { fetchImpl, provider }
}

const input = (garments: string[]) => ({
  personImageUrl: '/uploads/person.png',
  garmentImageUrls: garments.map((name) => `/uploads/${name}.png`),
  angle: 'front' as const,
})

describe('VilaoImageProvider', () => {
  afterEach(() => vi.restoreAllMocks())

  it('gửi đủ ảnh người và mọi món qua trường image[]', async () => {
    const { fetchImpl, provider } = setup(() => Response.json({ data: [{ b64_json: pngBytes.toString('base64') }] }))

    expect(await provider.generate(input(['top', 'bottom', 'shoes']))).toEqual({
      imageUrl: '/uploads/generated.png',
      storageKey: 'generated.png',
    })
    const [url, init] = fetchImpl.mock.calls[0]!
    const form = init!.body as FormData
    expect(url).toBe('https://api.vilao.ai/v1/images/edits')
    expect(form.getAll('image[]')).toHaveLength(4)
    expect(form.get('image')).toBeNull()
    expect(form.get('model')).toBe('dw/xai/grok-imagine-image~r2')
    expect(form.get('size')).toBe('3:4')
  })

  it('ghi lý do lỗi vào log nhưng không đưa tên nhà cung cấp cho người dùng', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { provider } = setup(() => Response.json({ error: { message: 'model not subscribed' } }, { status: 403 }))

    await expect(provider.generate(input(['top']))).rejects.toMatchObject({
      statusCode: 502,
      publicMessage: 'Không thể kết nối dịch vụ tạo ảnh. Vui lòng thử lại.',
    })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('model not subscribed'))
  })

  it('đổi kiểu cỡ ảnh khi seller từ chối cỡ đang gửi', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const responses = [
      Response.json({ error: { message: 'Upstream detail: Kích thước ảnh không được hỗ trợ' } }, { status: 400 }),
      Response.json({ error: { message: 'size must be `auto` or WIDTHxHEIGHT' } }, { status: 400 }),
      Response.json({ data: [{ b64_json: pngBytes.toString('base64') }] }),
    ]
    const { fetchImpl, provider } = setup(() => responses.shift()!)

    await provider.generate(input(['top']))
    expect(fetchImpl.mock.calls.map(([, init]) => (init!.body as FormData).get('size'))).toEqual(['3:4', '1024x1536', 'auto'])
  })

  it('không gửi lại khi bị từ chối vì lý do khác', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { fetchImpl, provider } = setup(() => Response.json({ error: { message: 'chỉ nhận tối đa 2 file ảnh tham chiếu' } }, { status: 400 }))

    await expect(provider.generate(input(['top', 'bottom']))).rejects.toMatchObject({ statusCode: 400 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('chọn kiểu cỡ ảnh gửi trước theo seller và model', () => {
    expect(vilaoSizes('tiyu/gpt-image-2.5', '3:4')[0]).toBe('1024x1536')
    expect(vilaoSizes('ims/flow-nano-banana-2-lite', '1:1')[0]).toBe('1024x1024')
    expect(vilaoSizes('vtrg/2k-gpt-image-2', '9:16')[0]).toBe('9:16')
    expect(vilaoSizes('dw/xai/grok-imagine-image~r2', '4:5')[0]).toBe('3:4')
  })
})

describe('PlanRoutedImageProvider', () => {
  it('chỉ chuyển sang Vilao khi preferVilao', async () => {
    const fake = (imageUrl: string): ImageProvider => ({ generate: async () => ({ imageUrl }) })
    const provider = new PlanRoutedImageProvider(fake('main'), fake('vilao'))

    expect(await provider.generate({ ...input(['top']), preferVilao: true })).toEqual({ imageUrl: 'vilao' })
    expect(await provider.generate({ ...input(['top']), preferVilao: false })).toEqual({ imageUrl: 'main' })
    expect(await provider.generate(input(['top']))).toEqual({ imageUrl: 'main' })
  })
})
