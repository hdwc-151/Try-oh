import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SocialSnapshot } from '../../../server/social/types'
import * as apiClient from '../../services/api-client'
import { socialApi } from '../../services/social-api'
import { useGuideStore } from '../guide/guide-store'
import { OutfitHistory } from './OutfitHistory'

vi.mock('../../services/social-api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/social-api')>()
  return { ...original, socialApi: { ...original.socialApi, snapshot: vi.fn() } }
})

afterEach(() => {
  vi.clearAllMocks()
})

const outfit = { id: 'outfit-1', frontImageUrl: '/uploads/f.webp', backImageUrl: null, garmentIds: [], createdAt: '2026-12-01T00:00:00.000Z' }

describe('OutfitHistory', () => {
  it('shows an error with retry instead of an endless spinner when friends cannot load', async () => {
    vi.mocked(socialApi.snapshot).mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(new Promise(() => {}))
    render(<OutfitHistory outfits={[outfit]} isLoading={false} error={null} onDelete={async () => {}} onBack={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa tải được danh sách bạn bè.')
    expect(screen.queryByRole('button', { name: 'Xin ý kiến bạn bè' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(socialApi.snapshot).toHaveBeenCalledTimes(2))
    // While retrying the poll button is back in its loading state.
    expect(screen.getByRole('button', { name: 'Xin ý kiến bạn bè' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  const socialWith = (friends: { id: string; name: string }[]) => ({
    me: { id: 'me' }, friends, groups: [], posts: [], polls: [], policies: [],
  }) as unknown as SocialSnapshot
  const twoOutfits = [outfit, { ...outfit, id: 'outfit-2' }]
  const show = (friends: { id: string; name: string }[]) => {
    vi.mocked(socialApi.snapshot).mockResolvedValue(socialWith(friends))
    const { container } = render(<OutfitHistory outfits={twoOutfits} isLoading={false} error={null} onDelete={async () => {}} onBack={() => {}} />)
    return (id: string) => container.querySelector<HTMLElement>(`[data-guide="${id}"]`)
  }

  it('hướng dẫn bình chọn: có bạn thì chỉ vào Xin ý kiến bạn bè', async () => {
    const mark = show([{ id: 'f', name: 'Lan' }])
    await waitFor(() => expect(mark('poll-friends')).toBeInTheDocument())
    expect(mark('poll-link')).toBeNull()
  })

  it('hướng dẫn bình chọn: chưa có bạn thì chỉ vào chia sẻ bằng link', async () => {
    const mark = show([])
    await waitFor(() => expect(mark('poll-link')).toHaveTextContent('Chia sẻ bình chọn A/B'))
    expect(mark('poll-friends')).toBeNull()
  })

  it.each([[true, ['poll']], [false, []]])('tạo link bình chọn (máy chủ nhận: %s) thì tích việc: %j', async (ok, done) => {
    window.localStorage.clear()
    useGuideStore.getState().load('u1')
    useGuideStore.getState().open()
    const request = vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (_url, init) => init?.method === 'POST'
      ? new Response(JSON.stringify(ok ? { slug: 's', expires: Date.now() } : { message: 'Lỗi' }), { status: ok ? 201 : 500 })
      : new Response(JSON.stringify({ items: [] })))
    const mark = show([])
    await waitFor(() => expect(mark('poll-link')).toBeInTheDocument())
    fireEvent.click(mark('poll-link')!)
    await waitFor(() => expect(mark('poll-pick')).toBeInTheDocument())
    screen.getAllByRole('checkbox', { name: /Bộ thử/ }).forEach((box) => fireEvent.click(box))
    fireEvent.click(mark('poll-consent')!.querySelector('input')!)
    fireEvent.click(mark('poll-submit')!)
    await waitFor(() => expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true))
    if (ok) await screen.findByRole('button', { name: 'Thu hồi' })
    else await screen.findByRole('alert')
    expect(useGuideStore.getState().done).toEqual(done)
    request.mockRestore()
  })
})
