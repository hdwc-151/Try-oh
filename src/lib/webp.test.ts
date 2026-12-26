// @vitest-environment node
// Blob của jsdom chưa có arrayBuffer().
import { describe, expect, it } from 'vitest'
import { withoutColorProfile } from './webp'

const chunk = (name: string, data: number[]) => {
  const size = [data.length & 255, data.length >> 8, 0, 0]
  return [...[...name].map(letter => letter.charCodeAt(0)), ...size, ...data, ...(data.length % 2 ? [0] : [])]
}
const webp = (flags: number, ...chunks: number[][]) => {
  const body = [...'WEBP'].map(letter => letter.charCodeAt(0)).concat(chunk('VP8X', [flags, 0, 0, 0, 9, 0, 0, 9, 0, 0]), ...chunks)
  return new Uint8Array([...'RIFF'].map(letter => letter.charCodeAt(0)).concat([body.length & 255, body.length >> 8, 0, 0], body))
}
const read = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())]

describe('withoutColorProfile', () => {
  const pixels = chunk('VP8 ', [1, 2, 3, 4])

  it('gỡ hồ sơ màu và giữ nguyên phần điểm ảnh', async () => {
    const source = new Blob([webp(0x30, chunk('ICCP', [7, 7, 7]), pixels)], { type: 'image/webp' })
    const result = await withoutColorProfile(source)
    expect(result.type).toBe('image/webp')
    expect(await read(result)).toEqual([...webp(0x10, pixels)])
  })

  it('không đụng tới ảnh không có hồ sơ màu hoặc không phải WebP', async () => {
    const plain = new Blob([webp(0x10, pixels)], { type: 'image/webp' })
    expect(await withoutColorProfile(plain)).toBe(plain)
    const png = new Blob(['png'], { type: 'image/png' })
    expect(await withoutColorProfile(png)).toBe(png)
  })
})
