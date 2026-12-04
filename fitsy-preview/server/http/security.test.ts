import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'
import { setSecurityHeaders } from './security.js'

describe('security headers', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('allows signed Supabase images only from the configured HTTPS origin', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('IMAGE_STORAGE', 'supabase')
    vi.stubEnv('SUPABASE_URL', 'https://project.supabase.co')
    const headers = new Map<string, string>()
    const response = { setHeader: (name: string, value: string) => { headers.set(name, value) } } as unknown as Response
    setSecurityHeaders({} as Request, response, (() => undefined) as NextFunction)
    expect(headers.get('Content-Security-Policy')).toContain('https://project.supabase.co')
    expect(headers.get('Content-Security-Policy')).not.toContain('https://*.supabase.co')
  })

  it('allows only the configured R2 image origin in production CSP', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('R2_ACCOUNT_ID', 'abc123')
    const headers = new Map<string, string>()
    const response = { setHeader: (name: string, value: string) => { headers.set(name, value) } } as unknown as Response
    let called = false

    setSecurityHeaders({} as Request, response, (() => { called = true }) as NextFunction)

    expect(called).toBe(true)
    expect(headers.get('Content-Security-Policy')).toContain("img-src 'self' data: blob: https://abc123.r2.cloudflarestorage.com")
  })

  it('allows the virtual-hosted bucket origin used by signed R2 URLs', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('R2_ACCOUNT_ID', 'abc123')
    vi.stubEnv('R2_BUCKET', 'fitting-room')
    const headers = new Map<string, string>()
    const response = { setHeader: (name: string, value: string) => { headers.set(name, value) } } as unknown as Response

    setSecurityHeaders({} as Request, response, (() => undefined) as NextFunction)

    expect(headers.get('Content-Security-Policy')).toContain('https://fitting-room.abc123.r2.cloudflarestorage.com')
  })

  it('ignores a malformed bucket name', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('R2_ACCOUNT_ID', 'abc123')
    vi.stubEnv('R2_BUCKET', 'bad bucket; img-src *')
    const headers = new Map<string, string>()
    const response = { setHeader: (name: string, value: string) => { headers.set(name, value) } } as unknown as Response

    setSecurityHeaders({} as Request, response, (() => undefined) as NextFunction)

    expect(headers.get('Content-Security-Policy')).not.toContain('bad bucket')
    expect(headers.get('Content-Security-Policy')).toContain('https://abc123.r2.cloudflarestorage.com')
  })

  it('ignores malformed optional image origins', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('R2_ACCOUNT_ID', 'bad id; img-src *')
    vi.stubEnv('R2_PUBLIC_URL', 'javascript:alert(1)')
    const headers = new Map<string, string>()
    const response = { setHeader: (name: string, value: string) => { headers.set(name, value) } } as unknown as Response

    setSecurityHeaders({} as Request, response, (() => undefined) as NextFunction)

    expect(headers.get('Content-Security-Policy')).toContain("img-src 'self' data: blob: https://images.unsplash.com https://down-vn.img.susercontent.com https://cf.shopee.vn;")
    expect(headers.get('Content-Security-Policy')).not.toContain('bad id')
  })

  describe('Sentry ingest origin', () => {
    const BASE_CONNECT_SRC = "'self' https://staticimgly.com https://api.open-meteo.com"

    const productionConnectSrc = (env: { VITE_SENTRY_DSN?: string; SENTRY_DSN?: string }) => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('DECART_API_KEY', '')
      vi.stubEnv('VITE_SENTRY_DSN', env.VITE_SENTRY_DSN ?? '')
      vi.stubEnv('SENTRY_DSN', env.SENTRY_DSN ?? '')
      const headers = new Map<string, string>()
      const response = { setHeader: (name: string, value: string) => { headers.set(name, value) } } as unknown as Response
      setSecurityHeaders({} as Request, response, (() => undefined) as NextFunction)
      return /connect-src ([^;]*);/.exec(headers.get('Content-Security-Policy') ?? '')?.[1]
    }

    it('is not allowed when no DSN is configured', () => {
      expect(productionConnectSrc({})).toBe(BASE_CONNECT_SRC)
    })

    it('allows only the ingest origin of the browser DSN, without the key or project path', () => {
      const connectSrc = productionConnectSrc({ VITE_SENTRY_DSN: 'https://publickey@o123.ingest.us.sentry.io/456' })

      expect(connectSrc).toBe(`${BASE_CONNECT_SRC} https://o123.ingest.us.sentry.io`)
    })

    it('falls back to the server DSN', () => {
      expect(productionConnectSrc({ SENTRY_DSN: 'https://key@o9.ingest.de.sentry.io/1' }))
        .toBe(`${BASE_CONNECT_SRC} https://o9.ingest.de.sentry.io`)
    })

    it.each([
      'http://key@o1.ingest.sentry.io/1',
      'not a url',
      'javascript:alert(1)',
      'https://key@evil.example;script-src/1',
      'https://key@*.sentry.io/1',
      '   ',
    ])('ignores the malformed or non-https DSN %j', (dsn) => {
      expect(productionConnectSrc({ VITE_SENTRY_DSN: dsn })).toBe(BASE_CONNECT_SRC)
    })
  })
})

