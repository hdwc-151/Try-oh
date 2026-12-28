import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFetch } from './api-client'
import { tryOnApi } from './try-on-api'

vi.mock('./api-client', () => ({ apiFetch: vi.fn() }))
const mock = vi.mocked(apiFetch)
const requestedKey = (index: number) => new Headers(mock.mock.calls[index]?.[1]?.headers).get('Idempotency-Key')

beforeEach(() => {
  vi.useFakeTimers()
  mock.mockReset()
  tryOnApi.clearCache()
})
afterEach(() => vi.useRealTimers())

it('reuses the request key after a timeout and recovers the exact receipt after a dropped response', async () => {
  mock.mockRejectedValueOnce(new TypeError('connection lost'))
  mock.mockResolvedValue(new Response(null, { status: 202 }))

  const unconfirmed = expect(tryOnApi.generateAngle('front', ['garment'], true, true))
    .rejects.toThrow('Chưa xác nhận được kết quả')
  await vi.runAllTimersAsync()
  await unconfirmed
  const originalKey = requestedKey(0)
  expect(originalKey).toBeTruthy()
  expect(mock.mock.calls.slice(1).map(([path]) => path))
    .toEqual(Array(4).fill('/api/generations/receipt'))
  expect(requestedKey(4)).toBe(originalKey)

  const recovered = { angle: 'front', imageUrl: '/uploads/one.webp', createdAt: 'now', credits: { remaining: 9 } }
  mock.mockClear()
  mock.mockRejectedValueOnce(new TypeError('connection lost'))
  mock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 200, body: recovered })))

  const first = tryOnApi.generateAngle('front', ['garment'], true, true)
  const second = tryOnApi.generateAngle('front', ['garment'], true, true)
  expect(mock).toHaveBeenCalledTimes(1)
  expect(requestedKey(0)).toBe(originalKey)

  await vi.advanceTimersByTimeAsync(2_000)
  expect(await Promise.all([first, second])).toEqual([recovered, recovered])
  expect(mock).toHaveBeenCalledTimes(2)
  expect(mock.mock.calls[1]?.[0]).toBe('/api/generations/receipt')
  expect(requestedKey(1)).toBe(originalKey)

  mock.mockResolvedValueOnce(new Response(JSON.stringify({ angle: 'front', imageUrl: '/uploads/two.webp' })))
  await tryOnApi.generateAngle('front', ['garment'], true, true)
  expect(requestedKey(2)).not.toBe(originalKey)
})

it('gửi món từ bài KOC và cờ ghi nguồn trong thân yêu cầu, tách khoá chống trùng theo món', async () => {
  vi.useRealTimers()
  const ok = () => new Response(JSON.stringify({ angle: 'front', imageUrl: '/uploads/remix.webp', createdAt: 'now' }))
  mock.mockImplementation(async () => ok())
  const remix = { kocItems: [{ postId: 'post-1', position: 2 }], creditInspiration: false }

  await tryOnApi.generateAngle('front', [], true, true, remix)
  expect(mock.mock.calls[0]?.[0]).toBe('/api/generations/angles/front')
  expect(JSON.parse(String(mock.mock.calls[0]?.[1]?.body))).toEqual({
    garmentIds: [], privacyConfirmed: true, preservePose: true,
    kocItems: [{ postId: 'post-1', position: 2 }], creditInspiration: false,
  })

  await tryOnApi.generateAngle('front', ['garment'], true, true)
  expect(JSON.parse(String(mock.mock.calls[1]?.[1]?.body))).not.toHaveProperty('kocItems')
  expect(requestedKey(1)).not.toBe(requestedKey(0))
})

it('đổi cờ ghi nguồn cảm hứng của một bộ đồ', async () => {
  vi.useRealTimers()
  mock.mockResolvedValueOnce(new Response(JSON.stringify({ credit: false })))
  await expect(tryOnApi.setInspirationCredit('outfit-1', false)).resolves.toBe(false)
  expect(mock.mock.calls[0]?.[0]).toBe('/api/generations/outfits/outfit-1/inspiration')
  expect(mock.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ credit: false }) })

  mock.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Không tìm thấy nguồn cảm hứng.' }), { status: 404 }))
  await expect(tryOnApi.setInspirationCredit('outfit-1', true)).rejects.toThrow('Không tìm thấy nguồn cảm hứng.')
})

it('admin tắt thử đồ (503 feature_disabled): báo ngay, không đọc biên nhận', async () => {
  vi.useRealTimers()
  mock.mockResolvedValueOnce(new Response(JSON.stringify({
    message: 'Tính năng này đang tạm dừng. Vui lòng thử lại sau.', code: 'feature_disabled', feature: 'try_on',
  }), { status: 503 }))
  await expect(tryOnApi.generateAngle('front', ['garment'], true, true)).rejects.toThrow('Tính năng này đang tạm dừng')
  expect(mock).toHaveBeenCalledTimes(1)
})

it('chờ tiếp lượt đang tạo qua biên nhận, không gửi yêu cầu tạo mới', async () => {
  const generated = { angle: 'front', imageUrl: '/uploads/one.webp', createdAt: 'now', credits: { remaining: 9 } }
  mock.mockResolvedValueOnce(new Response(JSON.stringify({ status: null }), { status: 202 }))
  mock.mockRejectedValueOnce(new TypeError('connection lost'))
  mock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 200, body: generated })))

  const resumed = tryOnApi.resumeGeneration({ key: 'key-12345', angle: 'front', startedAt: Date.now() })
  await vi.advanceTimersByTimeAsync(6_000)
  expect(await resumed).toEqual(generated)
  expect(mock.mock.calls.map(([path]) => path)).toEqual(Array(3).fill('/api/generations/receipt'))
  expect(requestedKey(0)).toBe('key-12345')
})

it('máy chủ không có yêu cầu đó thì báo chưa xác nhận được', async () => {
  mock.mockImplementation(async () => new Response('{}', { status: 404 }))
  const missing = expect(tryOnApi.resumeGeneration({ key: 'key-12345', angle: 'front', startedAt: Date.now() }))
    .rejects.toThrow('Chưa xác nhận được kết quả')
  await vi.runAllTimersAsync()
  await missing
  expect(mock).toHaveBeenCalledTimes(4)
})
