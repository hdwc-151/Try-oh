// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { SupabaseAuthService } from './supabase-auth-service.js'

const authUser = (name: string, displayName = name) => ({
  id: `id-${name}`,
  aud: 'authenticated',
  email: `${name}@example.com`,
  user_metadata: { display_name: displayName },
  app_metadata: {},
  created_at: '2026-01-01T00:00:00.000Z',
})

const session = (name: string) => ({
  access_token: `access-${name}`,
  refresh_token: `next-refresh-${name}`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: authUser(name),
})

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
// Unsigned-looking HS256 token: supabase-js then confirms it with GET /auth/v1/user.
type Amr = Array<{ method: string; timestamp: number }> | string[]
const secondsAgo = (seconds: number) => Math.floor(Date.now() / 1000) - seconds
const accessToken = (name: string, amr: Amr = [{ method: 'otp', timestamp: secondsAgo(5) }]) => [
  base64url({ alg: 'HS256', typ: 'JWT' }),
  base64url({ sub: `id-${name}`, email: `${name}@example.com`, exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000), user_metadata: { display_name: name }, app_metadata: {}, amr }),
  Buffer.from('signature').toString('base64url'),
].join('.')

type Call = { method: string; path: string; authorization: string | null; body: unknown }

const weakPassword = {
  code: 422,
  error_code: 'weak_password',
  msg: 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789, !@#$%^&*().',
  weak_password: { reasons: ['characters'] },
}

const createService = (options: { serviceRole?: boolean; logoutStatus?: number } = {}) => {
  const calls: Call[] = []
  const failedPasswords = new Set<string>()
  let googleBusyLookups = 0
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const headers = new Headers(init?.headers)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : null
    const call = { method: init?.method ?? 'GET', path: url.pathname + url.search, authorization: headers.get('authorization'), body }
    calls.push(call)
    const json = (status: number, value: unknown) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') !== 'id_token') {
      if (body?.password === 'wrong') return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      if (body?.password === 'busy' || body?.refresh_token === 'refresh-busy') return json(429, { error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' })
      if (typeof body?.password === 'string') return json(200, session('alice'))
      if (String(body?.refresh_token).startsWith('unknown-')) return json(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
      // Slow enough that two refreshes overlap.
      await new Promise(resolve => setTimeout(resolve, 40))
      return json(200, session(String(body?.refresh_token).replace('refresh-', '')))
    }
    if (url.pathname === '/auth/v1/user' && call.method === 'PUT') {
      if (body?.password === 'only-lowercase') return json(422, weakPassword)
      if (body?.password === 'Same-pass-1') return json(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' })
      if (body?.password === 'Locked-pass-1') return json(401, { error_code: 'insufficient_aal', msg: 'AAL2 session is required' })
      if (body?.password === 'Broken-pass-1') return json(500, { error_code: 'unexpected_failure', msg: 'boom' })
      if (body?.password === 'Flaky-pass-1' && !failedPasswords.has('flaky')) {
        failedPasswords.add('flaky')
        return json(500, { error_code: 'unexpected_failure', msg: 'boom' })
      }
      if (body?.password === 'Old-session-1') return json(401, { error_code: 'reauthentication_needed', msg: 'Password update requires reauthentication' })
      if (body?.email === 'cooldown@example.com') return json(429, { error_code: 'over_email_send_rate_limit', msg: 'too fast' })
      if (body?.email === 'smtp-down@example.com') return json(500, { error_code: 'unexpected_failure', msg: 'Error sending email change email' })
      if (body?.email === 'busy@example.com') return json(429, { error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' })
      if (body?.email === 'taken@example.com') return json(422, { error_code: 'email_exists', msg: 'A user with this email address has already been registered' })
      const data = body?.data as { display_name?: string } | undefined
      return json(200, authUser('alice', data?.display_name ?? 'alice'))
    }
    if (url.pathname === '/auth/v1/user') {
      const payload = call.authorization?.split('.')[1]
      const subject = payload ? (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string }).sub : undefined
      if (subject === 'id-busy') return json(429, { error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' })
      if (subject === 'id-google-busy') {
        googleBusyLookups += 1
        return googleBusyLookups === 1
          ? json(200, { ...authUser('google-busy'), app_metadata: { provider: 'google', providers: ['google'] } })
          : json(429, { error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' })
      }
      return json(200, subject === 'id-google'
        ? { ...authUser('google'), app_metadata: { provider: 'google', providers: ['google'] } }
        : authUser('alice'))
    }
    if (url.pathname === '/auth/v1/logout') return new Response(null, { status: options.logoutStatus ?? 204 })
    if (url.pathname === '/auth/v1/resend') {
      return body?.email === 'known@example.com' ? json(500, { error_code: 'unexpected_failure', msg: 'Error sending confirmation email' }) : json(200, {})
    }
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'id_token') {
      if (body?.id_token !== 'google-id-token') return json(400, { error_code: 'bad_id_token' })
      return json(200, { ...session('google'), user: { ...authUser('google'), user_metadata: { full_name: 'Lan Nguyễn', name: 'Lan Nguyễn' }, app_metadata: { provider: 'google', providers: ['google'] } } })
    }
    if (url.pathname === '/auth/v1/recover') {
      return body?.email === 'known@example.com' ? json(429, { error_code: 'over_email_send_rate_limit', msg: 'too fast' }) : json(200, {})
    }
    if (url.pathname === '/auth/v1/verify') {
      if (body?.token_hash === 'first-of-two') return json(200, { msg: 'Confirmation link accepted. Please proceed to confirm link sent to the other email', code: 200 })
      if (body?.token === '123456' || body?.token_hash === 'valid-hash') return json(200, session('alice'))
      return json(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }
    if (url.pathname === '/auth/v1/signup' && body?.password === 'only-lowercase') return json(422, weakPassword)
    if (url.pathname === '/auth/v1/signup') return json(200, authUser('new'))
    return json(404, { message: 'not found' })
  }) as typeof fetch
  const service = new SupabaseAuthService(
    'https://project.supabase.co',
    'sb_publishable_test',
    'https://app.example.com',
    options.serviceRole ? 'sb_secret_service_role' : undefined,
    fakeFetch,
  )
  return { service, calls }
}

describe('SupabaseAuthService', () => {
  it('does not reveal through the reset response whether an email has an account', async () => {
    const { service } = createService()
    await expect(service.requestPasswordReset('unknown@example.com')).resolves.toBeUndefined()
    await expect(service.requestPasswordReset('known@example.com')).resolves.toBeUndefined()
  })

  it('sends the reset email in the language of the page that asked for it', async () => {
    const { service, calls } = createService()
    await service.requestPasswordReset('unknown@example.com', 'en')
    expect(decodeURIComponent(calls.at(-1)!.path)).toContain('redirect_to=https://app.example.com/reset-password?lang=en')
  })

  it('does not reveal through the resend response whether an email has an account', async () => {
    const { service } = createService()
    await expect(service.resendSignupConfirmation('unknown@example.com')).resolves.toBeUndefined()
    await expect(service.resendSignupConfirmation('known@example.com')).resolves.toBeUndefined()
  })

  it('signs in with the code or link from an email and rejects a used one', async () => {
    const { service, calls } = createService()
    const byCode = await service.verifyEmailCode({ type: 'signup', email: ' Alice@Example.com ', code: '123456', password: 'Password-1' })
    expect(byCode).toMatchObject({ status: 'session', session: { user: { id: 'id-alice' } } })
    expect(calls[0]?.body).toMatchObject({ email: 'alice@example.com', token: '123456', type: 'email' })
    const byLink = await service.verifyEmailCode({ type: 'recovery', tokenHash: 'valid-hash' })
    expect(byLink).toMatchObject({ status: 'session', session: { token: 'access-alice' } })
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'used-hash', password: 'Password-1' })).rejects.toMatchObject({ statusCode: 400, code: 'email_code_invalid' })
  })

  it('stores the password of the person who verifies the sign-up', async () => {
    const { service, calls } = createService()
    await service.verifyEmailCode({ type: 'signup', tokenHash: 'valid-hash', password: 'Password-1' })
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', path: '/auth/v1/user', authorization: 'Bearer access-alice', body: { password: 'Password-1' } })
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'valid-hash', password: 'Same-pass-1' })).resolves.toMatchObject({ status: 'session' })
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'valid-hash', password: 'Flaky-pass-1' })).resolves.toMatchObject({ status: 'session' })
  })

  it('does not spend the sign-up token without a usable password', async () => {
    const { service, calls } = createService()
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'valid-hash', password: '' })).rejects.toMatchObject({ statusCode: 400, code: 'password_required' })
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'valid-hash', password: 'only-lowercase' })).rejects.toMatchObject({ statusCode: 400, code: 'password_invalid' })
    expect(calls).toEqual([])
  })

  it('gives no session and revokes it when the password cannot be stored', async () => {
    const { service, calls } = createService()
    await expect(service.verifyEmailCode({ type: 'signup', tokenHash: 'valid-hash', password: 'Broken-pass-1' })).rejects.toMatchObject({ code: 'password_not_saved' })
    expect(calls.filter(call => call.method === 'PUT')).toHaveLength(2)
    expect(calls.at(-1)).toMatchObject({ path: '/auth/v1/logout?scope=local', authorization: 'Bearer access-alice' })
  })

  it('never opens a session from an email change', async () => {
    const { service, calls } = createService()
    await expect(service.verifyEmailCode({ type: 'email_change', tokenHash: 'valid-hash' })).resolves.toEqual({ status: 'email-changed', userId: 'id-alice' })
    expect(calls.at(-1)?.path).toBe('/auth/v1/logout?scope=local')
  })

  it('reports an email change that still needs the other inbox', async () => {
    const { service } = createService()
    await expect(service.verifyEmailCode({ type: 'email_change', tokenHash: 'first-of-two' })).resolves.toEqual({ status: 'pending' })
  })

  it('stores the mail language at sign-up and flags the pending confirmation', async () => {
    const { service, calls } = createService()
    await expect(service.register({ email: 'new@example.com', displayName: 'New', password: 'password-1', language: 'en' }))
      .rejects.toMatchObject({ statusCode: 403, code: 'email_confirmation_required' })
    expect(calls.at(-1)?.body).toMatchObject({ data: { display_name: 'New', lang: 'en' } })
  })

  it('says which characters a rejected password needs', async () => {
    const { service } = createService()
    const rejected = { statusCode: 400, publicMessage: 'Mật khẩu cần có đủ chữ thường, chữ hoa, số và ký tự đặc biệt.' }
    await expect(service.register({ email: 'new@example.com', displayName: 'New', password: 'only-lowercase' })).rejects.toMatchObject(rejected)
    await expect(service.resetPassword({ accessToken: accessToken('alice'), refreshToken: 'refresh-alice', password: 'only-lowercase' })).rejects.toMatchObject(rejected)
  })

  it('resets the password only for a session that just came from the mailbox', async () => {
    const { service, calls } = createService()
    const reset = (amr: Amr) => service.resetPassword({ accessToken: accessToken('alice', amr), refreshToken: 'refresh-alice', password: 'Password-2' })
    const refused = { statusCode: 400, publicMessage: 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.' }
    await expect(reset([{ method: 'password', timestamp: secondsAgo(5) }])).rejects.toMatchObject(refused)
    await expect(reset([{ method: 'otp', timestamp: secondsAgo(2 * 60 * 60) }])).rejects.toMatchObject(refused)
    await expect(reset(['otp'])).rejects.toMatchObject(refused)
    expect(calls.some(call => call.method === 'PUT')).toBe(false)
    await expect(reset([{ method: 'recovery', timestamp: secondsAgo(60) }])).resolves.toMatchObject({ user: { id: 'id-alice' } })
  })

  it('explains an account locked by an authenticator', async () => {
    const { service } = createService()
    const locked = { statusCode: 400, publicMessage: expect.stringContaining('xác thực hai lớp') }
    await expect(service.resetPassword({ accessToken: accessToken('alice'), refreshToken: 'refresh-alice', password: 'Locked-pass-1' })).rejects.toMatchObject(locked)
    await expect(service.changePassword('id-alice', { currentPassword: 'right', newPassword: 'Locked-pass-1' }, accessToken('alice'))).rejects.toMatchObject(locked)
  })

  it('deletes a Google-only account only after a recent Google sign-in', async () => {
    const { service } = createService()
    const confirm = (amr: Amr) => service.confirmIdentity('id-google', { password: '' }, accessToken('google', amr))
    await expect(confirm([{ method: 'password', timestamp: secondsAgo(5) }])).rejects.toMatchObject({ statusCode: 403 })
    await expect(confirm([{ method: 'oauth', timestamp: secondsAgo(20 * 60) }])).rejects.toMatchObject({ statusCode: 403 })
    await expect(confirm([{ method: 'oauth', timestamp: secondsAgo(5) }])).resolves.toBeUndefined()
  })

  it('reports a busy account service when confirming an account deletion', async () => {
    const { service } = createService()
    const busy = { statusCode: 503, code: 'auth_unavailable' }
    await expect(service.confirmIdentity('id-busy', { password: 'right' }, accessToken('busy'))).rejects.toMatchObject(busy)
    await expect(service.confirmIdentity('id-google-busy', { password: '' }, accessToken('google-busy', [{ method: 'oauth', timestamp: secondsAgo(5) }])))
      .rejects.toMatchObject(busy)
  })

  it('answers an email change to a taken address like one whose mail could not be sent', async () => {
    const { service } = createService()
    const change = (newEmail: string) => service.changeEmail('id-alice', { newEmail, password: 'right' }, accessToken('alice'))
    for (const newEmail of ['taken@example.com', 'cooldown@example.com', 'smtp-down@example.com']) {
      await expect(change(newEmail)).resolves.toMatchObject({ id: 'id-alice', email: 'alice@example.com' })
    }
    await expect(change('busy@example.com')).rejects.toMatchObject({ statusCode: 503, code: 'auth_unavailable' })
  })

  it('asks for a new sign-in when Supabase finds the session too old to change the password', async () => {
    const { service } = createService()
    await expect(service.changePassword('id-alice', { currentPassword: 'right', newPassword: 'Old-session-1' }, accessToken('alice')))
      .rejects.toMatchObject({ statusCode: 400, publicMessage: 'Hãy đăng xuất, đăng nhập lại rồi đổi mật khẩu.' })
  })

  it('does not call a busy account service a wrong password or a signed-out session', async () => {
    const { service } = createService()
    await expect(service.login('alice@example.com', 'wrong')).rejects.toMatchObject({ statusCode: 401 })
    await expect(service.login('alice@example.com', 'busy')).rejects.toMatchObject({ statusCode: 503, code: 'auth_unavailable' })
    await expect(service.refresh('refresh-busy')).rejects.toMatchObject({ statusCode: 503 })
  })

  it('asks Supabase about a refused refresh token once', async () => {
    const { service, calls } = createService()
    expect(await service.refresh('x')).toBeNull()
    expect(await service.refresh('has spaces in it')).toBeNull()
    expect(calls).toEqual([])
    expect(await service.refresh('unknown-token', '1.1.1.1')).toBeNull()
    expect(await service.refresh('unknown-token', '1.1.1.1')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  it('exchanges a refresh token shared by many requests once', async () => {
    const { service, calls } = createService()
    const results = await Promise.all(Array.from({ length: 50 }, () => service.refresh('refresh-alice', '1.1.1.1')))
    expect(results.every(item => item?.token === 'access-alice')).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('limits failed refreshes per address and forgets them after the window', async () => {
    const { service } = createService()
    for (let attempt = 0; attempt < 35; attempt += 1) await service.refresh('refresh-alice', '1.1.1.1')
    for (let attempt = 0; attempt < 30; attempt += 1) expect(await service.refresh(`unknown-${attempt}`, '1.1.1.1')).toBeNull()
    await expect(service.refresh('unknown-next', '1.1.1.1')).rejects.toMatchObject({ statusCode: 429 })
    expect(await service.refresh('unknown-next', '2.2.2.2')).toBeNull()
    const later = Date.now() + 6 * 60_000
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
    try {
      expect(await service.refresh('unknown-later', '1.1.1.1')).toBeNull()
    } finally {
      clock.mockRestore()
    }
  })

  it('reports a sign-out of all devices that Supabase did not confirm', async () => {
    const { service } = createService({ logoutStatus: 500 })
    await expect(service.logout(accessToken('alice'), { everywhere: true })).rejects.toMatchObject({ statusCode: 502 })
    await expect(service.logout(accessToken('alice'))).resolves.toBeUndefined()
  })

  it('saves the mail language of the signed-in account only', async () => {
    const { service, calls } = createService()
    await service.updateMailLanguage('id-alice', 'en', accessToken('alice'))
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', path: '/auth/v1/user', body: { data: { lang: 'en' } } })
    await expect(service.updateMailLanguage('id-bob', 'en', accessToken('alice'))).rejects.toMatchObject({ statusCode: 400 })
    await expect(service.updateMailLanguage('id-alice', 'en', null)).rejects.toMatchObject({ statusCode: 401 })
  })

  it('never hands one user the session of another when refreshes overlap', async () => {
    const { service } = createService()
    const [alice, bob, carol] = await Promise.all([
      service.refresh('refresh-alice'),
      service.refresh('refresh-bob'),
      service.refresh('refresh-carol'),
    ])
    expect(alice?.user.id).toBe('id-alice')
    expect(bob?.user.id).toBe('id-bob')
    expect(carol?.user.id).toBe('id-carol')
    expect(bob?.token).toBe('access-bob')
    expect(bob?.refreshToken).toBe('next-refresh-bob')
  })

  it('updates the profile with the caller\'s own token', async () => {
    const { service, calls } = createService()
    const updated = await service.updateProfile('id-alice', { displayName: 'Alice Mới' }, 'token-alice')
    expect(updated.displayName).toBe('Alice Mới')
    const call = calls.find(item => item.method === 'PUT')
    expect(call).toMatchObject({ path: '/auth/v1/user', authorization: 'Bearer token-alice', body: { data: { display_name: 'Alice Mới' } } })
  })

  it('rejects a profile update that came back for a different user', async () => {
    const { service } = createService()
    await expect(service.updateProfile('id-bob', { displayName: 'Bob Mới' }, 'token-bob')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('verifies an access token once and reuses the result', async () => {
    const { service, calls } = createService()
    const token = accessToken('alice')
    const first = await service.authenticate(token)
    const second = await service.authenticate(token)
    expect(first?.id).toBe('id-alice')
    expect(second).toEqual(first)
    expect(calls.filter(call => call.path === '/auth/v1/user' && call.method === 'GET')).toHaveLength(1)
  })

  it('revokes the session at sign-out and forgets the cached token', async () => {
    const { service, calls } = createService()
    const token = accessToken('alice')
    await service.authenticate(token)
    await service.logout(token)
    expect(calls.some(call => call.path === '/auth/v1/logout?scope=local' && call.authorization === `Bearer ${token}`)).toBe(true)
    await service.authenticate(token)
    expect(calls.filter(call => call.path === '/auth/v1/user' && call.method === 'GET')).toHaveLength(2)
  })

  it('turns a Google identity into a session and takes the name Google sends', async () => {
    const { service, calls } = createService()
    const result = await service.signInWithIdToken('google', 'google-id-token')
    expect(calls.some(call => call.path === '/auth/v1/token?grant_type=id_token' && (call.body as { id_token?: string }).id_token === 'google-id-token')).toBe(true)
    expect(result.token).toBe('access-google')
    expect(result.refreshToken).toBe('next-refresh-google')
    expect(result.user).toMatchObject({ id: 'id-google', displayName: 'Lan Nguyễn', hasPassword: false })
    await expect(service.signInWithIdToken('google', '')).rejects.toMatchObject({ statusCode: 400 })
  })
})
