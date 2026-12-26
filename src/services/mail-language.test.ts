import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setAppLanguageLive } from '../i18n'
import { apiFetch } from './api-client'
import { syncMailLanguage } from './mail-language'

vi.mock('./api-client', () => ({ apiFetch: vi.fn() }))

describe('syncMailLanguage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setAppLanguageLive('vi')
    vi.mocked(apiFetch).mockReset().mockResolvedValue(new Response(null, { status: 204 }))
  })

  it('tells the server once per account and language', async () => {
    await syncMailLanguage('u1')
    await syncMailLanguage('u1')
    expect(apiFetch).toHaveBeenCalledTimes(1)
    setAppLanguageLive('en')
    await syncMailLanguage('u1')
    await syncMailLanguage('u2')
    expect(apiFetch).toHaveBeenCalledTimes(3)
    setAppLanguageLive('vi')
  })

  it('tries again later when the server did not save it', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce(new Response(null, { status: 502 })).mockRejectedValueOnce(new Error('offline'))
    await syncMailLanguage('u1')
    await syncMailLanguage('u1')
    await syncMailLanguage('u1')
    expect(apiFetch).toHaveBeenCalledTimes(3)
  })
})
