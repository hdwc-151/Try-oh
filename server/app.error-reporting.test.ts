// @vitest-environment node
// Chỉ lỗi không lường trước (500) mới được gửi lên Sentry; lỗi phía client thì không.
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'
import { AuthService } from './auth/auth-service.js'
import { AuthStore } from './auth/auth-store.js'
import { SqliteGarmentRepository } from './garments/sqlite-garment-repository.js'
import { reportError } from './observability.js'
import { MockImageProvider } from './providers/mock-image-provider.js'
import { LocalImageStorage } from './storage/local-image-storage.js'
import { SqliteUserDataRepository } from './user-data/sqlite-user-data-repository.js'

vi.mock('./observability.js', () => ({
  reportError: vi.fn(),
  flushErrorReports: vi.fn(async () => undefined),
}))

const MUTATION = { 'X-Fitting-Room-Request': '1' }

describe('error reporting', () => {
  let directory: string
  let server: Server
  let baseUrl: string
  let cookie: string
  let garments: SqliteGarmentRepository
  let closers: Array<() => void>

  beforeEach(async () => {
    vi.mocked(reportError).mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    directory = mkdtempSync(path.join(tmpdir(), 'fitsy-errors-'))
    const databasePath = path.join(directory, 'test.sqlite')
    const authStore = new AuthStore(databasePath)
    garments = new SqliteGarmentRepository(databasePath)
    const userData = new SqliteUserDataRepository(databasePath)
    const images = new LocalImageStorage(path.join(directory, 'uploads'))
    await images.ensureReady()
    const app = createApp(garments, userData, images, path.join(directory, 'uploads'), new MockImageProvider(0), new AuthService(authStore))
    server = app.listen(0)
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    closers = [() => authStore.close(), () => garments.close(), () => userData.close()]

    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { ...MUTATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', displayName: 'User', password: 'password-123' }),
    })
    expect(registered.status).toBe(201)
    cookie = registered.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await new Promise<void>(resolve => server.close(() => resolve()))
    for (const close of closers) close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('reports an unexpected failure once, tagged with the request id returned to the client', async () => {
    const failure = new Error('database unavailable')
    vi.spyOn(garments, 'list').mockRejectedValue(failure)

    const response = await fetch(`${baseUrl}/api/garments`, { headers: { Cookie: cookie } })
    const body = await response.json() as { requestId?: string }

    expect(response.status).toBe(500)
    expect(body.requestId).toBeTruthy()
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(reportError).toHaveBeenCalledWith(failure, { requestId: body.requestId, source: 'http' })
  })

  it('does not report client errors', async () => {
    const malformed = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { ...MUTATION, 'Content-Type': 'application/json' },
      body: '{"email":',
    })
    const wrongPassword = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { ...MUTATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', password: 'wrong-password' }),
    })
    const missingApi = await fetch(`${baseUrl}/api/does-not-exist`, { headers: { Cookie: cookie } })

    expect(malformed.status).toBe(400)
    expect(wrongPassword.status).toBeGreaterThanOrEqual(400)
    expect(wrongPassword.status).toBeLessThan(500)
    expect(missingApi.status).toBe(404)
    expect(reportError).not.toHaveBeenCalled()
  })

  it('answers other Express 4xx errors with their own status and does not report them', async () => {
    // router: URIError status 400 khi giải mã tham số route, xảy ra trước requireAuth.
    const badParam = await fetch(`${baseUrl}/uploads/%E0`)
    const badParamApi = await fetch(`${baseUrl}/api/garments/%E0%A4%A`, { method: 'DELETE', headers: { ...MUTATION, Cookie: cookie } })
    // body-parser: charset/encoding không hỗ trợ (415).
    const badCharset = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { ...MUTATION, 'Content-Type': 'application/json; charset=latin9' },
      body: JSON.stringify({ email: 'user@example.com', password: 'password-123' }),
    })
    const badEncoding = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { ...MUTATION, 'Content-Type': 'application/json', 'Content-Encoding': 'foo' },
      body: JSON.stringify({ email: 'user@example.com', password: 'password-123' }),
    })

    expect(badParam.status).toBe(400)
    expect(badParamApi.status).toBe(400)
    expect(badCharset.status).toBe(415)
    expect(badEncoding.status).toBe(415)
    expect(await badParam.json()).toEqual({ message: 'Yêu cầu không hợp lệ.' })
    expect(reportError).not.toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
  })

  it('still reports upstream errors that carry a 4xx status but are not Express client errors', async () => {
    // Ví dụ lỗi SDK (Supabase...) có status 401: là lỗi cấu hình máy chủ, không phải lỗi của client.
    const failure = Object.assign(new Error('invalid service key'), { status: 401 })
    vi.spyOn(garments, 'list').mockRejectedValue(failure)

    const response = await fetch(`${baseUrl}/api/garments`, { headers: { Cookie: cookie } })

    expect(response.status).toBe(500)
    expect(reportError).toHaveBeenCalledWith(failure, expect.objectContaining({ source: 'http' }))
  })
})
