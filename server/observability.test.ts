import { describe, expect, it } from 'vitest'
import type { ErrorEvent } from '@sentry/node'
import { flushErrorReports, reportError, scrubBreadcrumb, scrubEvent } from './observability.js'

describe('observability', () => {
  it('does nothing without SENTRY_DSN', async () => {
    expect(() => reportError(new Error('boom'), { requestId: 'req-12345678', source: 'http' })).not.toThrow()
    await expect(flushErrorReports(10)).resolves.toBeUndefined()
  })

  it('strips cookies, credentials, bodies and query strings from events', () => {
    const event = {
      type: undefined,
      request: {
        url: 'https://fitsy.example/api/auth/reset?token=secret#access_token=abc',
        method: 'POST',
        data: { password: 'hunter2' },
        query_string: 'token=secret',
        cookies: { fitting_room_session: 'session-secret' },
        headers: {
          Authorization: 'Bearer secret',
          Cookie: 'fitting_room_session=session-secret',
          'User-Agent': 'Mozilla/5.0',
          'X-Request-Id': 'req-12345678',
        },
      },
    } as ErrorEvent

    const scrubbed = scrubEvent(event)

    expect(scrubbed.request).toEqual({
      url: 'https://fitsy.example/api/auth/reset',
      method: 'POST',
      headers: { 'User-Agent': 'Mozilla/5.0', 'X-Request-Id': 'req-12345678' },
    })
  })

  it('removes query strings from breadcrumb URLs', () => {
    const breadcrumb = scrubBreadcrumb({
      category: 'http',
      data: {
        url: 'https://bucket.account.r2.cloudflarestorage.com/key.webp?X-Amz-Signature=secret',
        'http.query': '?X-Amz-Signature=secret',
        'http.fragment': '#x',
        status_code: 200,
      },
    })

    expect(breadcrumb.data).toEqual({
      url: 'https://bucket.account.r2.cloudflarestorage.com/key.webp',
      status_code: 200,
    })
  })
})
