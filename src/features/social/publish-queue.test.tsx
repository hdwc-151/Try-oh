import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SocialRequestError, socialApi } from '../../services/social-api'
import { PublishStatus } from './PublishStatus'
import { clearPublishing, startPublishing } from './publish-queue'
import { publishStorage, type StoredJob } from './publish-storage'

vi.mock('../../services/social-api', async (load) => ({ ...await load<typeof import('../../services/social-api')>(), socialApi: { publish: vi.fn(), act: vi.fn() } }))
vi.mock('./publish-storage', () => ({ publishStorage: { save: vi.fn(async () => undefined), remove: vi.fn(async () => undefined), clear: vi.fn(async () => undefined), list: vi.fn(async () => []) } }))

const content = { kind: 'post' as const, files: [new File(['x'], 'a.webp', { type: 'image/webp' })], fields: { caption: 'Đi làm', visibility: 'friends' } }
const formOf = (call: number) => vi.mocked(socialApi.publish).mock.calls[call]![0]

describe('publish queue', () => {
  beforeEach(() => {
    URL.createObjectURL ??= () => 'blob:preview'
    URL.revokeObjectURL ??= () => undefined
    vi.mocked(socialApi.publish).mockReset()
    vi.mocked(socialApi.act).mockReset()
    vi.mocked(publishStorage.list).mockReset().mockResolvedValue([])
    vi.mocked(publishStorage.save).mockClear()
    vi.mocked(publishStorage.remove).mockClear()
  })
  afterEach(() => clearPublishing('u1'))

  it('keeps showing the post after the page that started it is gone, then reports success', async () => {
    let finish!: (snapshot: never) => void
    vi.mocked(socialApi.publish).mockReturnValue(new Promise(resolve => { finish = resolve }))
    render(<PublishStatus userId="u1" />)
    act(() => startPublishing('u1', content))
    expect(await screen.findByText('Đang đăng bài…')).toBeInTheDocument()
    await waitFor(() => expect(socialApi.publish).toHaveBeenCalled())
    await act(async () => finish({} as never))
    expect(await screen.findByText('Đã đăng bài')).toBeInTheDocument()
  })

  it('retries a failed post with the same id so the server cannot create it twice', async () => {
    vi.mocked(socialApi.publish).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({} as never)
    render(<PublishStatus userId="u1" />)
    act(() => startPublishing('u1', content))
    expect(await screen.findByText('Kết nối tới máy chủ bị gián đoạn. Vui lòng thử lại.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Đã đăng bài')).toBeInTheDocument()
    expect(formOf(0).get('clientId')).toMatch(/^[0-9a-f-]{36}$/)
    expect(formOf(1).get('clientId')).toBe(formOf(0).get('clientId'))
    expect(vi.mocked(socialApi.publish).mock.calls.map(call => call[1])).toEqual(['u1', 'u1'])
  })

  it('does not put the photos back in the browser when sending fails after logout', async () => {
    let fail!: (cause: Error) => void
    vi.mocked(socialApi.publish).mockReturnValue(new Promise((_, reject) => { fail = reject }))
    render(<PublishStatus userId="u1" />)
    act(() => startPublishing('u1', content))
    await waitFor(() => expect(socialApi.publish).toHaveBeenCalled())
    const id = String(formOf(0).get('clientId'))
    vi.mocked(publishStorage.save).mockClear()

    await act(() => clearPublishing('u1'))
    await act(async () => fail(new TypeError('Failed to fetch')))
    await waitFor(() => expect(publishStorage.remove).toHaveBeenCalledWith(id))
    expect(publishStorage.save).not.toHaveBeenCalled()
  })

  it.each([
    [401, 'Bạn cần đăng nhập để tiếp tục.', false],
    [409, 'Tài khoản đã thay đổi. Tải lại trang để tiếp tục.', false],
    [409, 'Bài này đang được xử lý.', true],
  ])('after a %i "%s" keeps the photos in the browser: %s', async (status, message, kept) => {
    vi.mocked(socialApi.publish).mockRejectedValue(new SocialRequestError(message, status))
    render(<PublishStatus userId="u1" />)
    act(() => startPublishing('u1', content))
    expect(await screen.findByText(message)).toBeInTheDocument()
    const id = String(formOf(0).get('clientId'))
    if (kept) expect(publishStorage.save).toHaveBeenLastCalledWith(expect.objectContaining({ id, failed: message }))
    else {
      expect(publishStorage.remove).toHaveBeenCalledWith(id)
      expect(publishStorage.save).not.toHaveBeenCalledWith(expect.objectContaining({ failed: message }))
    }
  })

  it('sends an interrupted post again after a reload, but leaves a failed one for the user', async () => {
    const stored = (id: string, extra: Partial<StoredJob> = {}) => ({ ...content, id, userId: 'u1', createdAt: Date.now(), ...extra }) as StoredJob
    vi.mocked(publishStorage.list).mockResolvedValueOnce([stored('job-sending'), stored('job-failed', { failed: 'Ảnh không hợp lệ.' })])
    vi.mocked(socialApi.publish).mockResolvedValue({} as never)
    render(<PublishStatus userId="u1" />)
    expect(await screen.findByText('Ảnh không hợp lệ.')).toBeInTheDocument()
    expect(await screen.findByText('Đã đăng bài')).toBeInTheDocument()
    expect(socialApi.publish).toHaveBeenCalledTimes(1)
    expect(formOf(0).get('clientId')).toBe('job-sending')
  })
})
