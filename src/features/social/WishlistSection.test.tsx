import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WishlistItem } from '../../../server/koc/types'
import type { SocialPost } from '../../../server/social/types'
import { kocApi } from '../../services/koc-api'
import { ProfileFeed } from './ProfileFeed'
import { WishlistSection } from './WishlistSection'

vi.mock('../../services/koc-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/koc-api')>()),
  kocApi: {
    wishlist: vi.fn(),
    removeWishlist: vi.fn(async () => false),
    feedPosts: vi.fn(async () => []),
  },
}))

const item = (productId: string, extra: Partial<WishlistItem> = {}): WishlistItem => ({
  productId, title: `Sản phẩm ${productId}`, priceVnd: 250000, imageUrl: null, buyUrl: `/go/${productId}`,
  available: true, sourcePostId: null, addedAt: '2026-12-01T00:00:00.000Z', ...extra,
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('WishlistSection', () => {
  it('lists saved products with buy links, sold-out state and the source post', async () => {
    vi.mocked(kocApi.wishlist).mockResolvedValue([item('p1', { sourcePostId: 'post-1' }), item('p2', { available: false })])
    const onOpenPost = vi.fn()
    render(<WishlistSection onOpenPost={onOpenPost} />)
    const list = await screen.findByRole('list', { name: 'Sản phẩm muốn mua' })
    expect(screen.getByRole('heading', { name: 'Muốn mua' })).toBeInTheDocument()
    expect(screen.getByText('2 món')).toBeInTheDocument()
    const buy = within(list).getByRole('link', { name: 'Mua Sản phẩm p1 (mở tab mới)' })
    expect(buy).toHaveAttribute('href', '/go/p1')
    expect(buy).toHaveAttribute('rel', 'noopener noreferrer sponsored')
    expect(within(list).queryByRole('link', { name: /Mua Sản phẩm p2/ })).not.toBeInTheDocument()
    expect(within(list).getByText('Hết hàng')).toBeInTheDocument()
    expect(within(list).getAllByText('250.000₫')).toHaveLength(2)

    fireEvent.click(within(list).getByRole('button', { name: 'Xem bài' }))
    expect(onOpenPost).toHaveBeenCalledWith('post-1')
  })

  it('removes a product', async () => {
    vi.mocked(kocApi.wishlist).mockResolvedValue([item('p1'), item('p2')])
    render(<WishlistSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ lưu Sản phẩm p1' }))
    await waitFor(() => expect(screen.queryByText('Sản phẩm p1')).not.toBeInTheDocument())
    expect(kocApi.removeWishlist).toHaveBeenCalledWith('p1')
    expect(screen.getByText('Sản phẩm p2')).toBeInTheDocument()
  })

  it('shows empty and error states, and retries', async () => {
    vi.mocked(kocApi.wishlist).mockRejectedValueOnce(new Error('Không tải được danh sách muốn mua.')).mockResolvedValue([])
    render(<WishlistSection />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách muốn mua.')
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText(/Chưa có món nào/)).toBeInTheDocument()
  })

  it('reloads when the reload key changes', async () => {
    vi.mocked(kocApi.wishlist).mockResolvedValueOnce([]).mockResolvedValueOnce([item('p9')])
    const { rerender } = render(<WishlistSection reloadKey={0} />)
    await screen.findByText(/Chưa có món nào/)
    rerender(<WishlistSection reloadKey={1} />)
    expect(await screen.findByText('Sản phẩm p9')).toBeInTheDocument()
  })
})

describe('ProfileFeed', () => {
  const post = (id: string, koc: boolean): SocialPost => ({
    id, owner: { id: 'linh', name: 'Linh', username: 'linh', avatar: '', creator: koc, ...(koc ? { koc: true } : {}) }, caption: `Bài ${id}`,
    imageUrls: [`/uploads/${id}.webp`], visibility: 'public', groupIds: [], createdAt: 1, creator: koc,
  })

  it('opens KOC Studio posts in the detail view and zooms other posts', async () => {
    vi.mocked(kocApi.feedPosts).mockResolvedValue([{ id: 'k1', styleTags: [], occasionTags: [], affiliateDisclosed: false, items: [
      { position: 0, label: 'Áo', imageIndex: 0, matchLevel: 'exact', category: 'tops', product: null },
      { position: 1, label: 'Quần', imageIndex: 0, matchLevel: 'exact', category: 'bottoms', product: null },
    ] }])
    const onZoom = vi.fn()
    const onOpenKocPost = vi.fn()
    render(<ProfileFeed polls={[]} posts={[post('k1', true), post('legacy', true)]} onZoom={onZoom} onOpenKocPost={onOpenKocPost} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Xem bài: Bài k1' }))
    expect(onOpenKocPost).toHaveBeenCalledWith('k1')
    expect(kocApi.feedPosts).toHaveBeenCalledWith(['k1', 'legacy'])
    expect(screen.getByText('2 món')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Bài legacy'))
    expect(onZoom).toHaveBeenCalledWith('/uploads/legacy.webp')
  })

  it('does not ask for KOC details without a detail handler', () => {
    render(<ProfileFeed polls={[]} posts={[post('k1', true)]} onZoom={() => {}} />)
    expect(kocApi.feedPosts).not.toHaveBeenCalled()
  })
})
