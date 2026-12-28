// @vitest-environment node
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { runtimeConfig } from '../config/runtime-config.js'
import type { AuthBackend, AuthResult } from './auth-backend.js'
import { createAuthRouter, OAUTH_COOKIE, SESSION_COOKIE } from './auth-http.js'
import { AuthError } from './auth-service.js'
import { GoogleOAuth } from './google-oauth.js'

const result: AuthResult = {
  user: { id: 'user-1', email: 'lan@gmail.com', displayName: 'Lan Nguyễn', createdAt: '2026-11-11T00:00:00.000Z', role: 'user', status: 'active', hasPassword: false },
  token: 'access-token',
  refreshToken: 'refresh-token',
  expiresAt: new Date(Date.now() + 3_600_000),
}

const redeemed: Array<{ code: string; verifier: string; redirectUri: string }> = []
const identities: string[] = []

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const googleFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const form = new URLSearchParams(String(init?.body))
  redeemed.push({ code: form.get('code') ?? '', verifier: form.get('code_verifier') ?? '', redirectUri: form.get('redirect_uri') ?? '' })
  expect(String(input)).toBe('https://oauth2.googleapis.com/token')
  expect(form.get('client_secret')).toBe('google-secret')
  if (form.get('code') !== 'good-code') {
    return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
  }
  return new Response(JSON.stringify({ id_token: 'id-token-for-' + form.get('code') }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}) as typeof fetch

const backend = (google = true): AuthBackend => ({
  register: async () => result,
  login: async () => result,
  authenticate: async () => null,
  logout: async () => undefined,
  ...(google ? {
    signInWithIdToken: async (_provider: 'google', idToken: string) => {
      identities.push(idToken)
      return result
    },
  } : {}),
})

const listen = (auth: AuthBackend, google: GoogleOAuth | null) => {
  const app = express()
  app.use(express.json())
  app.use('/api/auth', createAuthRouter(auth, false, 30, undefined, undefined, undefined, google))
  const server = app.listen(0)
  return { server, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

describe('Google sign-in through our own domain', () => {
  let server: Server
  let baseUrl: string

  beforeAll(() => {
    const google = new GoogleOAuth({
      clientId: 'google-client-id',
      clientSecret: 'google-secret',
      redirectUri: 'https://fitsy.example/api/auth/oauth/callback',
      fetchImpl: googleFetch,
    })
    const started = listen(backend(), google)
    server = started.server
    baseUrl = started.baseUrl
  })
  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))
  beforeEach(() => { redeemed.length = 0; identities.length = 0 })

  const cookieValue = (response: Response, name: string) => response.headers.getSetCookie()
    .map(value => value.split(';')[0])
    .find(value => value.startsWith(name + '='))

  /** The deep link the mobile return page opens (also the href of its button). */
  const appLink = async (response: Response) => {
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/text\/html/)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const href = /id="open-app" href="([^"]+)"/.exec(await response.text())?.[1] ?? ''
    return href.replace(/&amp;/g, '&')
  }

  const start = async (query = '') => {
    const response = await fetch(`${baseUrl}/api/auth/oauth/google${query}`, { redirect: 'manual' })
    const location = response.headers.get('location') ?? ''
    return { response, location, state: new URL(location).searchParams.get('state') ?? '', cookie: cookieValue(response, OAUTH_COOKIE) }
  }

  it('sends people to Google itself, never to the Supabase project host', async () => {
    const { response, location, cookie } = await start('?next=/koc')
    expect(response.status).toBe(302)
    const url = new URL(location)
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('client_id')).toBe('google-client-id')
    expect(url.searchParams.get('redirect_uri')).toBe('https://fitsy.example/api/auth/oauth/callback')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/)
    expect(location).not.toContain('supabase')
    expect(cookie).toBeTruthy()
    expect(response.headers.getSetCookie().find(value => value.startsWith(OAUTH_COOKIE))).toMatch(/HttpOnly/i)
  })

  it('signs in and returns to the requested page', async () => {
    const { state, cookie } = await start('?next=/koc')
    const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual', headers: { Cookie: cookie! } })
    expect(callback.status).toBe(303)
    expect(callback.headers.get('location')).toBe('/koc')
    expect(cookieValue(callback, SESSION_COOKIE)).toBe(`${SESSION_COOKIE}=access-token`)
    expect(redeemed[0]?.code).toBe('good-code')
    expect(redeemed[0]?.verifier.length).toBeGreaterThanOrEqual(43)
    expect(identities).toEqual(['id-token-for-good-code'])
  })

  it('refuses a callback from another browser, and a state replayed later', async () => {
    const { state, cookie } = await start()
    const forged = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual' })
    expect(forged.headers.get('location')).toBe('/login?auth_error=google_expired')
    expect(cookieValue(forged, SESSION_COOKIE)).toBeUndefined()
    expect(redeemed).toEqual([])

    // The forged attempt consumed the state, so even the real browser has to start over.
    const replay = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual', headers: { Cookie: cookie! } })
    expect(replay.headers.get('location')).toBe('/login?auth_error=google_expired')
  })

  it('reports a cancelled or rejected sign-in without a session', async () => {
    const cancelled = await start().then(({ state, cookie }) =>
      fetch(`${baseUrl}/api/auth/oauth/callback?error=access_denied&state=${state}`, { redirect: 'manual', headers: { Cookie: cookie! } }))
    expect(cancelled.headers.get('location')).toBe('/login?auth_error=google_cancelled')

    const { state, cookie } = await start()
    const failed = await fetch(`${baseUrl}/api/auth/oauth/callback?code=stolen-code&state=${state}`, { redirect: 'manual', headers: { Cookie: cookie! } })
    expect(failed.headers.get('location')).toBe('/login?auth_error=google_failed')
    expect(cookieValue(failed, SESSION_COOKIE)).toBeUndefined()
    expect(identities).toEqual([])
  })

  it('never redirects off-site after sign-in', async () => {
    for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example', '/api/auth/logout']) {
      const { state, cookie } = await start('?next=' + encodeURIComponent(next))
      const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual', headers: { Cookie: cookie! } })
      expect(callback.headers.get('location')).toBe('/')
    }
  })

  it('hands the mobile app a one-time code it can only spend once', async () => {
    const { location, state } = await start('?client=mobile&redirect=' + encodeURIComponent('fitsy://auth-callback'))
    expect(location).toContain('accounts.google.com')
    // No browser cookie is involved: the app receives the code on its own deep link.
    const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual' })
    expect(cookieValue(callback, SESSION_COOKIE)).toBeUndefined()
    const link = await appLink(callback)
    expect(link).toContain('fitsy://auth-callback?fitsy_code=')
    const handoff = new URL(link).searchParams.get('fitsy_code')

    const claim = await fetch(`${baseUrl}/api/auth/oauth/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: handoff }),
    })
    expect(await claim.json()).toMatchObject({ accessToken: 'access-token', refreshToken: 'refresh-token' })

    const replay = await fetch(`${baseUrl}/api/auth/oauth/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: handoff }),
    })
    expect(replay.status).toBe(400)
  })

  it('gives a mobile session only to the app that started the sign-in', async () => {
    const post = (path: string, body: unknown) => fetch(`${baseUrl}/api/auth/oauth/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const signIn = async () => {
      const started = await post('google/mobile', { redirect: 'fitsy://auth-callback' })
      const { url, claimSecret } = await started.json() as { url: string; claimSecret: string }
      const state = new URL(url).searchParams.get('state')
      expect(url).not.toContain(claimSecret)
      const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual' })
      return { claimSecret, code: new URL(await appLink(callback)).searchParams.get('fitsy_code') }
    }

    const mine = await signIn()
    const claim = await post('session', mine)
    expect(await claim.json()).toEqual({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresAt: result.expiresAt.getTime() })

    const caught = await signIn()
    expect((await post('session', { code: caught.code })).status).toBe(400)
    const other = await signIn()
    expect((await post('session', { code: other.code, claimSecret: mine.claimSecret })).status).toBe(400)

    expect((await post('google/mobile', { redirect: 'evil://steal' })).status).toBe(400)
  })

  it('refuses a mobile redirect the operator did not list', async () => {
    const response = await fetch(`${baseUrl}/api/auth/oauth/google?client=mobile&redirect=${encodeURIComponent('evil://steal')}`, { redirect: 'manual' })
    expect(response.status).toBe(400)
  })

  it('accepts an Expo Go address only while a wildcard entry is listed', async () => {
    const expoGo = 'exp://192.168.1.5:8081/--/auth-callback'
    const blocked = await fetch(`${baseUrl}/api/auth/oauth/google?client=mobile&redirect=${encodeURIComponent(expoGo)}`, { redirect: 'manual' })
    expect(blocked.status).toBe(400)

    const listed = runtimeConfig.mobileAuthRedirects
    runtimeConfig.mobileAuthRedirects = [...listed, 'exp://*']
    try {
      const { state } = await start('?client=mobile&redirect=' + encodeURIComponent(expoGo))
      const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual' })
      expect(await appLink(callback)).toContain(expoGo + '?fitsy_code=')
    } finally {
      runtimeConfig.mobileAuthRedirects = listed
    }
  })

  it('sends the mobile app back with the reason when Google is cancelled', async () => {
    const { state } = await start('?client=mobile')
    const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?error=access_denied&state=${state}`, { redirect: 'manual' })
    expect(await appLink(callback)).toBe('fitsy://auth-callback?auth_error=google_cancelled')
  })

  it('opens the app from the return page without trusting any inline script but its own', async () => {
    const { state } = await start('?client=mobile')
    const callback = await fetch(`${baseUrl}/api/auth/oauth/callback?code=good-code&state=${state}`, { redirect: 'manual' })
    const csp = callback.headers.get('content-security-policy') ?? ''
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)?.[1]
    expect(nonce).toBeTruthy()
    expect(csp).toContain("default-src 'none'")
    const body = await callback.clone().text()
    expect(body).toContain(`<script nonce="${nonce}">`)
    // Android Chrome gets an intent:// link, which it hands to the app even without a tap.
    expect(body).toContain('intent://auth-callback?fitsy_code=')
    expect(body).toContain('#Intent;scheme=fitsy;package=vn.fitsy.app;end')
  })
})

describe('androidIntentUrl', () => {
  it('rewrites app and Expo Go deep links, and refuses anything else', async () => {
    const { androidIntentUrl } = await import('./mobile-return-page.js')
    expect(androidIntentUrl('fitsy://auth-callback?fitsy_code=abc')).toBe('intent://auth-callback?fitsy_code=abc#Intent;scheme=fitsy;package=vn.fitsy.app;end')
    expect(androidIntentUrl('exp://192.168.1.5:8081/--/auth-callback?fitsy_code=abc'))
      .toBe('intent://192.168.1.5:8081/--/auth-callback?fitsy_code=abc#Intent;scheme=exp;end')
    expect(androidIntentUrl('not a link')).toBeNull()
    expect(androidIntentUrl('fitsy://x#Intent;scheme=evil;end')).toBeNull()
  })
})

describe('password re-checks', () => {
  it('share one limit per account across changing password, email and deleting the account', async () => {
    const wrong = async (): Promise<never> => { throw new AuthError(401, 'Mật khẩu không đúng.') }
    const { server, baseUrl } = listen({
      ...backend(false),
      authenticate: async () => result.user,
      changePassword: wrong,
      changeEmail: wrong,
      confirmIdentity: wrong,
      deleteAccount: async () => undefined,
    }, null)
    const send = (method: string, path: string, body: unknown) => fetch(`${baseUrl}/api/auth${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer access-token' }, body: JSON.stringify(body),
    })
    try {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await send('POST', attempt % 2 ? '/change-email' : '/change-password', {})
      }
      for (const [method, path] of [['POST', '/change-password'], ['POST', '/change-email'], ['DELETE', '/account']] as const) {
        expect((await send(method, path, { confirmation: 'DELETE' })).status).toBe(429)
      }
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})

describe('without Google credentials', () => {
  let server: Server
  let baseUrl: string
  beforeAll(() => {
    const started = listen(backend(false), null)
    server = started.server
    baseUrl = started.baseUrl
  })
  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

  it('hides the button and refuses to start', async () => {
    expect(await (await fetch(`${baseUrl}/api/auth/providers`)).json()).toEqual({ google: false })
    const start = await fetch(`${baseUrl}/api/auth/oauth/google`, { redirect: 'manual' })
    expect(start.status).toBe(303)
    expect(start.headers.get('location')).toBe('/login?auth_error=google_unavailable')
  })
})
