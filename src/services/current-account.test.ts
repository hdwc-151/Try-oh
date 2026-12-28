import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiFetch } from './api-client'
import { setCurrentAccount } from './current-account'
import { personApi } from './person-api'
import { socialApi } from './social-api'
import { tryOnApi } from './try-on-api'

vi.mock('./api-client', async (load) => ({ ...await load<typeof import('./api-client')>(), apiFetch: vi.fn() }))
const mock = vi.mocked(apiFetch)
const photo = new File(['x'], 'a.webp', { type: 'image/webp' })
const sentAccount = (index: number) => new Headers(mock.mock.calls[index]?.[1]?.headers).get('X-Fitsy-Account')
const uploadPerson = () => personApi.upload({ file: photo, width: 600, height: 900, warnings: [] })

beforeEach(() => {
  mock.mockReset().mockImplementation(async () => new Response('{}'))
  setCurrentAccount('u1')
})
afterEach(() => setCurrentAccount(null))

it('names the account shown in this tab on every photo upload', async () => {
  await uploadPerson()
  await tryOnApi.uploadOutfitPhoto(photo)
  await socialApi.publish(new FormData(), 'job-owner')
  await socialApi.act('poll-create', {}, 'job-owner')
  await socialApi.uploadAvatar(photo)
  expect([0, 1, 2, 3, 4].map(sentAccount)).toEqual(['u1', 'u1', 'job-owner', 'job-owner', 'u1'])
})

it('shows the account-changed message when the login cookie belongs to someone else', async () => {
  const message = 'Tài khoản đã thay đổi. Tải lại trang để tiếp tục.'
  mock.mockImplementation(async () => new Response(JSON.stringify({ message }), { status: 409 }))
  await expect(uploadPerson()).rejects.toThrow(message)
  await expect(tryOnApi.uploadOutfitPhoto(photo)).rejects.toThrow(message)
  await expect(socialApi.publish(new FormData(), 'u1')).rejects.toThrow(message)
})
