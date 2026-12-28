// @vitest-environment node
import type { AddressInfo } from 'node:net'
import express, { type ErrorRequestHandler } from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthBackend, AuthResult, EmailCodeInput, EmailCodeResult } from './auth-backend.js'
import { createAuthRouter, SESSION_COOKIE } from './auth-http.js'
import { AuthError } from './auth-service.js'

const session: AuthResult = {
  user: { id: 'user-1', email: 'lan@example.com', displayName: 'Lan', createdAt: '2026-11-11T00:00:00.000Z', role: 'user', status: 'active' },
  token: 'access-token',
  refreshToken: 'refresh-token',
  expiresAt: new Date(Date.now() + 3_600_000),
}

const closers: Array<() => Promise<void>> = []
afterEach(async () => { await Promise.all(closers.splice(0).map(close => close())) })

const start = (overrides: Partial<AuthBackend> = {}) => {
  const app = express()
  app.set('trust proxy', 1)
  app.use(express.json())
  app.use('/api/auth', createAuthRouter({
    register: async () => session,
    login: async () => session,
    authenticate: async () => null,
    logout: async () => undefined,
    ...overrides,
  }, false))
  const onError: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof AuthError) response.status(error.statusCode).json({ message: error.publicMessage, code: error.code })
    else response.status(500).end()
  }
  app.use(onError)
  const server = app.listen(0)
  closers.push(() => new Promise<void>(resolve => server.close(() => resolve())))
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`
  return (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(baseUrl + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  })
}

describe('POST /verify-email', () => {
  it('passes the typed password on for a sign-up', async () => {
    const verifyEmailCode = vi.fn(async (_input: EmailCodeInput): Promise<EmailCodeResult> => ({ status: 'session', session }))
    const post = start({ verifyEmailCode })
    const response = await post('/verify-email', { type: 'signup', tokenHash: 'signup-hash-1', password: 'Password-1' })
    expect(verifyEmailCode).toHaveBeenCalledWith({ type: 'signup', tokenHash: 'signup-hash-1', password: 'Password-1' })
    expect(response.headers.getSetCookie().some(value => value.startsWith(SESSION_COOKIE + '='))).toBe(true)
    await post('/verify-email', { type: 'signup', email: 'lan@example.com', code: '12345678' })
    expect(verifyEmailCode).toHaveBeenLastCalledWith({ type: 'signup', email: 'lan@example.com', code: '12345678', password: '' })
  })

  it('refreshes only a browser already signed in to the account whose email changed', async () => {
    const verifyEmailCode = async (): Promise<EmailCodeResult> => ({ status: 'email-changed', userId: 'user-1' })
    const refresh = async () => session
    const link = { type: 'email_change', tokenHash: 'change-hash-1' }

    const stranger = await start({ verifyEmailCode, refresh })('/verify-email', link)
    expect(await stranger.json()).toEqual({ status: 'email-changed' })
    expect(stranger.headers.getSetCookie()).toEqual([])

    const owner = await start({ verifyEmailCode, refresh, authenticate: async () => session.user })('/verify-email', link)
    expect(await owner.json()).toMatchObject({ status: 'email-changed', user: { id: 'user-1' } })
  })
})

describe('POST /login', () => {
  const from = (address: string) => ({ 'X-Forwarded-For': address })

  it('locks out the guessing address, not the owner of the account', async () => {
    const login = async (_email: string, password: string) => {
      if (password !== 'right') throw new AuthError(401, 'Email hoặc mật khẩu không đúng.')
      return session
    }
    const post = start({ login })
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect((await post('/login', { email: 'lan@example.com', password: 'guess' }, from('1.1.1.1'))).status).toBe(401)
    }
    expect((await post('/login', { email: 'lan@example.com', password: 'right' }, from('1.1.1.1'))).status).toBe(429)
    expect((await post('/login', { email: 'Lan@Example.com', password: 'right' }, from('2.2.2.2'))).status).toBe(200)
  })

  it('still caps guesses for one account across many addresses', async () => {
    const post = start({ login: async () => { throw new AuthError(401, 'Email hoặc mật khẩu không đúng.') } })
    for (let attempt = 0; attempt < 100; attempt += 1) {
      await post('/login', { email: 'lan@example.com', password: 'guess' }, from(`10.0.0.${attempt}`))
    }
    expect((await post('/login', { email: 'lan@example.com', password: 'guess' }, from('10.0.1.1'))).status).toBe(429)
  })
})

describe('POST /logout for all devices', () => {
  const cookies = { Cookie: 'fitting_room_refresh=refresh-token' }

  it('renews an expired session first so there is something to revoke', async () => {
    const logout = vi.fn(async () => undefined)
    const post = start({ logout, refresh: async () => session })
    expect((await post('/logout', { everywhere: true }, cookies)).status).toBe(204)
    expect(logout).toHaveBeenCalledWith('access-token', { everywhere: true })
  })

  it('does not report success when nothing was revoked', async () => {
    const failed = await start({
      authenticate: async () => session.user,
      logout: async () => { throw new AuthError(502, 'Chưa đăng xuất được khỏi mọi thiết bị. Vui lòng thử lại.') },
    })('/logout', { everywhere: true }, cookies)
    expect(failed.status).toBe(502)
    expect(failed.headers.getSetCookie()).toEqual([])
    expect((await start({ refresh: async () => null })('/logout', { everywhere: true }, cookies)).status).toBe(401)
    expect((await start()('/logout', {}, cookies)).status).toBe(204)
  })
})
