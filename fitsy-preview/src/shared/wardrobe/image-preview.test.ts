import { describe, expect, it } from 'vitest'
import { authenticatedImageSource, uploadProxyUrl } from './image-preview'

describe('outfit image requests', () => {
  const api = 'https://fitsy.example'

  it('authenticates stored photos and mock results without sending a token to external sources', () => {
    expect(authenticatedImageSource('/api/mock-images/front.svg?seed=aabbccddeeff', api, 'token', 320)).toEqual({
      uri: api + '/api/mock-images/front.svg?seed=aabbccddeeff',
      headers: { Authorization: 'Bearer token' },
    })
    expect(authenticatedImageSource('/uploads/front.webp', api, 'token', 320)).toEqual({
      uri: api + '/uploads/front.webp?w=320',
      headers: { Authorization: 'Bearer token' },
    })
    for (const source of ['https://external.example/uploads/front.webp', '//external.example/api/mock-images/back.svg', '/api/mock-images/other.svg']) {
      expect(authenticatedImageSource(source, api, 'token')?.headers).toBeUndefined()
    }
  })

  it('recovers the original only on the app storage route and does not loop', () => {
    expect(uploadProxyUrl('/uploads/front.webp?w=640', api)).toBe(api + '/uploads/front.webp?proxy=1')
    expect(uploadProxyUrl('/uploads/front.webp?proxy=1', api)).toBeUndefined()
    expect(uploadProxyUrl('https://external.example/uploads/front.webp', api)).toBeUndefined()
  })
})
