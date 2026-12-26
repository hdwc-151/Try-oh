import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KocFeedCard, KocFeedPage } from '../../../server/koc/types'
import { kocApi } from '../../services/koc-api'
import { InspirationFeed } from './InspirationFeed'

vi.mock('../../services/koc-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/koc-api')>()),
  kocApi: { inspiration: vi.fn() },
}))

const card = (id: string): KocFeedCard => ({
  id, owner: { id: 'linh', name: 'Linh', username: 'linh_style', avatar: '' }, title: `Bài ${id}`, coverUrl: '/uploads/a.webp',
  imageCount: 1, itemCount: 2, hasCommission: false, styleTags: [], occasionTags: [], publishedAt: '2026-12-01T00:00:00.000Z', saved: false,
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('InspirationFeed', () => {
  it('keeps "Xem thêm" usable when a filter changes while the next page is loading', async () => {
    let resolveMore: (page: KocFeedPage) => void = () => {}
    vi.mocked(kocApi.inspiration).mockImplementation(async (query) => {
      if (query?.cursor) return new Promise<KocFeedPage>((resolve) => { resolveMore = resolve })
      return { items: [card(query?.styleTags?.length ? 's1' : 'a1')], nextCursor: 'next' }
    })
    render(<InspirationFeed onOpenPost={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Xem thêm' }))
    expect(screen.getByRole('button', { name: 'Đang tải…' })).toBeDisabled()

    // Đổi bộ lọc khi trang sau còn đang tải.
    fireEvent.click(screen.getByRole('button', { name: 'Tối giản' }))
    await screen.findByRole('button', { name: 'Xem bài: Bài s1' })
    await act(async () => { resolveMore({ items: [card('late')], nextCursor: null }) })

    const more = screen.getByRole('button', { name: 'Xem thêm' })
    expect(more).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Xem bài: Bài late' })).not.toBeInTheDocument()
  })
})
