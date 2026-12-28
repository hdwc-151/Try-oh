import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { KocFeedCard, KocFeedPost } from '../../../server/koc/types'
import type { SocialPoll, SocialSnapshot } from '../../../server/social/types'
import { setFeatureFlags } from '../../lib/features'
import { kocApi } from '../../services/koc-api'
import { socialApi } from '../../services/social-api'
import { SocialPage } from './SocialPage'

const snapshot: SocialSnapshot = {
  me: { id: 'k', name: 'Kim', username: 'kim_koc', avatar: '🌿', birthDate: null, inviteCode: 'code', invitePolicy: 'known', defaultVisibility: 'private', profileVisibility: 'everyone' },
  friends: [], incoming: [], outgoing: [], groups: [], polls: [], blocked: [], notifications: [], policies: [], posts: [],
  creatorFeed: [], creators: [], followingIds: [], followerCount: 0, following: [],
}

vi.mock('../../services/social-api', () => ({
  socialApi: { snapshot: vi.fn(async () => snapshot), act: vi.fn(async () => snapshot) },
}))

// Theo dõi đang tạm ẩn mặc định; các test này kiểm tra lúc đã bật lại.
beforeAll(() => setFeatureFlags({ follow: true }))
vi.mock('../../services/koc-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/koc-api')>()),
  kocApi: {
    feedPosts: vi.fn(async () => []),
    inspiration: vi.fn(async () => ({ items: [], nextCursor: null })),
    feedPost: vi.fn(),
    savePost: vi.fn(async () => true),
    unsavePost: vi.fn(async () => false),
    addWishlist: vi.fn(async () => true),
    removeWishlist: vi.fn(async () => false),
    reportItem: vi.fn(),
  },
}))

const owner = { id: 'linh', name: 'Linh', username: 'linh_style', avatar: '' }
const card = (id: string, extra: Partial<KocFeedCard> = {}): KocFeedCard => ({
  id, owner, title: `Outfit ${id}`, coverUrl: `/uploads/${id}.webp`, imageCount: 1, itemCount: 2, hasCommission: false,
  styleTags: ['cong-so'], occasionTags: [], publishedAt: '2026-12-01T00:00:00.000Z', saved: false, ...extra,
})
const detail = (extra: Partial<KocFeedPost> = {}): KocFeedPost => ({
  ...card('post-1', { hasCommission: true }),
  caption: 'Đi làm thứ Hai', imageUrls: ['/uploads/post-1.webp'], affiliateDisclosed: true, isOwner: false,
  items: [
    { position: 0, imageIndex: 0, label: 'Áo sơ mi', category: 'tops', matchLevel: 'exact', reportedByMe: false, product: { id: 'p1', title: 'Áo sơ mi lụa', priceVnd: 199000, imageUrl: null, buyUrl: '/go/p1', wishlisted: false } },
    { position: 1, imageIndex: 0, label: 'Quần âu', category: 'bottoms', matchLevel: 'similar', reportedByMe: false, product: null },
  ],
  ...extra,
})

afterEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('SocialPage', () => {
  it('sends a KOC to KOC Studio instead of the social composer', async () => {
    const onOpenKocStudio = vi.fn()
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} onOpenKocStudio={onOpenKocStudio} koc />)
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng ảnh có sẵn' }))
    expect(onOpenKocStudio).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Đăng bộ đồ' })).not.toBeInTheDocument()
  })

  it('sends a KOC to KOC Studio from the quick action and the ?compose=1 link', async () => {
    const onOpenKocStudio = vi.fn()
    const { unmount } = render(<SocialPage mode="feed" composeSignal={1} onCreateOutfit={() => {}} onOpenKocStudio={onOpenKocStudio} koc />)
    await screen.findByRole('button', { name: 'Đăng ảnh có sẵn' })
    expect(onOpenKocStudio).toHaveBeenCalledTimes(1)
    unmount()

    window.history.replaceState(null, '', '/bang-tin?compose=1')
    const fromLink = vi.fn()
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} onOpenKocStudio={fromLink} koc />)
    await screen.findByRole('button', { name: 'Đăng ảnh có sẵn' })
    expect(fromLink).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Đăng bộ đồ' })).not.toBeInTheDocument()
  })

  it('switches to the Cảm hứng tab, filters and loads more', async () => {
    vi.mocked(kocApi.inspiration)
      .mockResolvedValueOnce({ items: [card('post-1', { hasCommission: true })], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [card('post-2')], nextCursor: null })
      .mockResolvedValue({ items: [card('post-3')], nextCursor: null })
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Cảm hứng' }))
    expect(window.location.search).toBe('?tab=cam-hung')
    expect(screen.getByRole('tab', { name: 'Cảm hứng' })).toHaveAttribute('aria-selected', 'true')

    const list = await screen.findByRole('list', { name: 'Bài cảm hứng' })
    expect(within(list).getByText('Có hoa hồng')).toBeInTheDocument()
    expect(within(list).getByText('2 món')).toBeInTheDocument()
    expect(kocApi.inspiration).toHaveBeenLastCalledWith({ scope: 'all', styleTags: [], occasionTags: [], limit: 12 })

    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm' }))
    expect(await screen.findByText('Outfit post-2')).toBeInTheDocument()
    expect(kocApi.inspiration).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c1' }))
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Đang theo dõi' }))
    fireEvent.click(screen.getByRole('button', { name: 'Công sở' }))
    await waitFor(() => expect(kocApi.inspiration).toHaveBeenLastCalledWith({ scope: 'following', styleTags: ['cong-so'], occasionTags: [], limit: 12 }))
    expect(screen.getByRole('button', { name: 'Công sở' })).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('Outfit post-3')).toBeInTheDocument()
    expect(screen.queryByText('Outfit post-1')).not.toBeInTheDocument()

    act(() => {
      window.history.pushState(null, '', '/bang-tin')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByRole('tab', { name: 'Bảng tin' })).toHaveAttribute('aria-selected', 'true')
  })

  it('hides the following filter for KOC accounts and shows an empty state', async () => {
    vi.mocked(kocApi.inspiration).mockResolvedValue({ items: [], nextCursor: null })
    window.history.replaceState(null, '', '/bang-tin?tab=cam-hung')
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} koc />)
    expect(await screen.findByText('Chưa có bài cảm hứng nào')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Đang theo dõi' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đã lưu' })).toBeInTheDocument()
  })

  it('opens a KOC post from ?koc=, closes it with Back and remixes it', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(detail())
    window.history.replaceState(null, '', '/bang-tin?koc=post-1')
    const onRemix = vi.fn()
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} onRemix={onRemix} />)
    const dialog = await screen.findByRole('dialog', { name: 'Outfit post-1' })
    expect(kocApi.feedPost).toHaveBeenCalledWith('post-1')
    expect(within(dialog).getByRole('link', { name: 'Mua Áo sơ mi (mở tab mới)' })).toHaveAttribute('href', '/go/p1')

    act(() => {
      window.history.pushState(null, '', '/bang-tin')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.queryByRole('dialog', { name: 'Outfit post-1' })).not.toBeInTheDocument()

    act(() => {
      window.history.pushState(null, '', '/bang-tin?koc=post-1')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Phối lại' }))
    expect(onRemix).toHaveBeenCalledWith(expect.objectContaining({ id: 'post-1' }))
    expect(window.location.search).toBe('')
    expect(screen.queryByRole('dialog', { name: 'Outfit post-1' })).not.toBeInTheDocument()
  })

  it('opens the inspiring KOC post from a poll option', async () => {
    const poll: SocialPoll = {
      id: 'poll-1', owner, title: 'Chọn bộ nào?', createdAt: 1, expiresAt: Date.now() + 3_600_000, closed: false, myVote: null, winnerId: null,
      outfits: [
        { id: 'o1', frontImageUrl: '/uploads/o1.webp', backImageUrl: null, official: false, inspiration: { postId: 'post-1', koc: { id: 'linh', name: 'Linh', username: 'linh_style' } } },
        { id: 'o2', frontImageUrl: '/uploads/o2.webp', backImageUrl: null, official: false },
      ],
      recipients: [], votes: [],
    }
    vi.mocked(socialApi.snapshot).mockResolvedValueOnce({ ...snapshot, polls: [poll] })
    vi.mocked(kocApi.feedPost).mockResolvedValue(detail())
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} />)
    const credit = await screen.findByRole('link', { name: 'Lấy cảm hứng từ Linh' })
    expect(credit).toHaveAttribute('href', '/bang-tin?koc=post-1')
    fireEvent.click(credit)
    expect(await screen.findByRole('dialog', { name: 'Outfit post-1' })).toBeInTheDocument()
    expect(window.location.search).toBe('?koc=post-1')
  })

  it('steps back over the dialog history entry before remixing, so Back does not repeat the feed', async () => {
    const poll: SocialPoll = {
      id: 'poll-1', owner, title: 'Chọn bộ nào?', createdAt: 1, expiresAt: Date.now() + 3_600_000, closed: false, myVote: null, winnerId: null,
      outfits: [
        { id: 'o1', frontImageUrl: '/uploads/o1.webp', backImageUrl: null, official: false, inspiration: { postId: 'post-1', koc: { id: 'linh', name: 'Linh', username: 'linh_style' } } },
        { id: 'o2', frontImageUrl: '/uploads/o2.webp', backImageUrl: null, official: false },
      ],
      recipients: [], votes: [],
    }
    vi.mocked(socialApi.snapshot).mockResolvedValueOnce({ ...snapshot, polls: [poll] })
    vi.mocked(kocApi.feedPost).mockResolvedValue(detail())
    window.history.replaceState(null, '', '/bang-tin')
    const before = window.history.length
    const onRemix = vi.fn()
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} onRemix={onRemix} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Lấy cảm hứng từ Linh' }))
    expect(window.history.length).toBe(before + 1)
    expect(window.history.state).toMatchObject({ kocDialog: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Phối lại' }))
    await waitFor(() => expect(onRemix).toHaveBeenCalledWith(expect.objectContaining({ id: 'post-1' })))
    // Back went over the dialog entry: we are on the original feed entry, not a copy of it.
    expect(window.history.state?.kocDialog).toBeUndefined()
    expect(window.location.search).toBe('')
  })

  it('still opens the composer for regular users', async () => {
    const onOpenKocStudio = vi.fn()
    render(<SocialPage mode="feed" onCreateOutfit={() => {}} onOpenKocStudio={onOpenKocStudio} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng ảnh có sẵn' }))
    expect(onOpenKocStudio).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Đăng bộ đồ' })).toBeInTheDocument()
  })
})
