import { afterEach, expect, it, vi } from 'vitest'
import { outfitPhotoFile } from './outfit-photo-file'

afterEach(() => { vi.unstubAllGlobals() })

const respond = (body: string, type: string, status = 200) => {
  const request = vi.fn(async () => new Response(new Blob([body], { type }), { status, headers: { 'Content-Type': type } }))
  vi.stubGlobal('fetch', request)
  return request
}

it('tải ảnh qua máy chủ và giữ đúng loại file', async () => {
  const request = respond('x', 'image/webp')
  const file = await outfitPhotoFile({ id: 'o1', frontImageUrl: '/uploads/a.webp' })
  expect(request).toHaveBeenCalledWith('/uploads/a.webp?proxy=1')
  expect(file.name).toBe('o1.webp')
  expect(file.type).toBe('image/webp')
})

it('máy chủ lỗi hoặc trả về không phải ảnh thì báo lỗi', async () => {
  respond('', 'image/webp', 404)
  await expect(outfitPhotoFile({ id: 'o1', frontImageUrl: '/uploads/a.webp' })).rejects.toThrow('404')
  respond('<html>', 'text/html')
  await expect(outfitPhotoFile({ id: 'o1', frontImageUrl: '/uploads/a.webp' })).rejects.toThrow('not an image')
})
