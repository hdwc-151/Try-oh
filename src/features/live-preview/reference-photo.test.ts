import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { prepareReferencePhoto } from './reference-photo'

const original = new File(['ảnh gốc có vị trí chụp'], 'IMG_0001.jpg', { type: 'image/jpeg' })
const close = vi.fn()
const drawImage = vi.fn()
const encoded = new Blob(['ảnh vẽ lại'], { type: 'image/jpeg' })
const encodeAs = (blob: Blob | null) => vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(blob))

beforeEach(() => {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 3072, height: 4096, close })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage } as never)
  encodeAs(encoded)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  close.mockClear()
  drawImage.mockClear()
})

it('redraws the photo at a bounded size instead of passing the original on', async () => {
  const photo = await prepareReferencePhoto(original)
  expect(photo).not.toBe(original)
  expect(photo).toMatchObject({ name: 'garment.jpg', type: 'image/jpeg', size: encoded.size })
  expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1152, 1536)
  expect(close).toHaveBeenCalledTimes(1)
})

it('reports an error when the photo cannot be decoded or encoded', async () => {
  encodeAs(null)
  await expect(prepareReferencePhoto(original)).rejects.toThrow('Không thể đọc ảnh.')

  vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('unsupported') }))
  await expect(prepareReferencePhoto(original)).rejects.toThrow('Không thể đọc ảnh.')
})
