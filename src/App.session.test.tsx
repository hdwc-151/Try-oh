import { render, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { clearPublishing } from './features/social/publish-queue'
import { clearDrafts, purgeExpiredDrafts } from './features/wardrobe/upload-garment/photo-drafts'
import { authApi } from './services/auth-api'
import App from './App'

vi.mock('./services/auth-api', () => ({ authApi: { me: vi.fn(), providers: vi.fn(async () => ({ google: false })) } }))
vi.mock('./features/social/publish-queue', async (load) => ({
  ...await load<typeof import('./features/social/publish-queue')>(), clearPublishing: vi.fn(async () => undefined),
}))
vi.mock('./features/wardrobe/upload-garment/photo-drafts', async (load) => ({
  ...await load<typeof import('./features/wardrobe/upload-garment/photo-drafts')>(),
  clearDrafts: vi.fn(async () => undefined), purgeExpiredDrafts: vi.fn(async () => undefined),
}))

beforeEach(() => {
  vi.mocked(clearDrafts).mockClear()
  vi.mocked(clearPublishing).mockClear()
  vi.mocked(purgeExpiredDrafts).mockClear()
  window.history.replaceState(null, '', '/login')
})

it('removes photos left in the browser once the server says nobody is signed in', async () => {
  vi.mocked(authApi.me).mockResolvedValue(null)
  render(<App />)
  await waitFor(() => expect(clearDrafts).toHaveBeenCalledWith())
  expect(clearPublishing).toHaveBeenCalledWith()
  expect(purgeExpiredDrafts).toHaveBeenCalledTimes(1)
})

it('keeps drafts when the session check fails', async () => {
  vi.mocked(authApi.me).mockRejectedValue(new Error('Máy chủ đang bận.'))
  const { findByText } = render(<App />)
  expect(await findByText('Máy chủ đang bận.')).toBeInTheDocument()
  expect(clearDrafts).not.toHaveBeenCalled()
  expect(clearPublishing).not.toHaveBeenCalled()
})
