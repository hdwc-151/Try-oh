import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KocFeedPost } from '../../../server/koc/types'
import { KocApiError, kocApi } from '../../services/koc-api'
import { KocPostDetailDialog } from './KocPostDetailDialog'

vi.mock('../../services/koc-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/koc-api')>()),
  kocApi: {
    feedPost: vi.fn(),
    savePost: vi.fn(async () => true),
    unsavePost: vi.fn(async () => false),
    addWishlist: vi.fn(async () => true),
    removeWishlist: vi.fn(async () => false),
    reportItem: vi.fn(),
  },
}))

const post = (extra: Partial<KocFeedPost> = {}): KocFeedPost => ({
  id: 'post-1', owner: { id: 'linh', name: 'Linh', username: 'linh_style', avatar: '' }, title: 'Đi làm thứ Hai', coverUrl: '/uploads/a.webp',
  imageCount: 1, itemCount: 2, hasCommission: true, styleTags: ['cong-so'], occasionTags: [], publishedAt: '2026-12-01T00:00:00.000Z', saved: false,
  caption: 'Áo sơ mi trắng với quần âu', imageUrls: ['/uploads/a.webp'], affiliateDisclosed: true, isOwner: false,
  items: [
    { position: 0, imageIndex: 0, label: 'Áo sơ mi', category: 'tops', matchLevel: 'exact', reportedByMe: false, product: { id: 'p1', title: 'Áo sơ mi lụa', priceVnd: 199000, imageUrl: null, buyUrl: '/go/p1', wishlisted: false } },
    { position: 1, imageIndex: 0, label: 'Quần âu', category: 'bottoms', matchLevel: 'similar', reportedByMe: false, product: null },
  ],
  ...extra,
})

afterEach(() => {
  vi.clearAllMocks()
})

const openReport = async (label: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Tuỳ chọn khác cho ${label}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Báo sản phẩm không đúng' }))
  return screen.findByRole('dialog', { name: 'Báo sản phẩm không đúng' })
}

describe('KocPostDetailDialog', () => {
  it('shows the post, its items, disclosure and buy links', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} />)
    const dialog = await screen.findByRole('dialog', { name: 'Đi làm thứ Hai' })
    expect(within(dialog).getByText('Có hoa hồng')).toBeInTheDocument()
    expect(within(dialog).getByText(/KOC có thể nhận hoa hồng/)).toBeInTheDocument()
    expect(within(dialog).getByText('Món tương tự')).toBeInTheDocument()
    expect(within(dialog).getByText('Sản phẩm tạm hết')).toBeInTheDocument()
    const buy = within(dialog).getByRole('link', { name: 'Mua Áo sơ mi (mở tab mới)' })
    expect(buy).toHaveAttribute('href', '/go/p1')
    expect(buy).toHaveAttribute('rel', 'noopener noreferrer sponsored')
    expect(buy).toHaveAttribute('target', '_blank')
    expect(within(dialog).queryByRole('link', { name: /Mua Quần âu/ })).not.toBeInTheDocument()
    // Không truyền onRemix thì không có nút Phối lại.
    expect(within(dialog).queryByRole('button', { name: 'Phối lại' })).not.toBeInTheDocument()
  })

  it('Escape on a zoomed image closes only the image, not the dialog or a modal underneath', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    const onClose = vi.fn()
    const underneath = vi.fn()
    window.addEventListener('keydown', underneath)
    try {
      render(<KocPostDetailDialog postId="post-1" onClose={onClose} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Phóng to ảnh 1' }))
      expect(screen.getByRole('dialog', { name: 'Xem ảnh phóng to' })).toBeInTheDocument()
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: 'Xem ảnh phóng to' })).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: 'Đi làm thứ Hai' })).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
      expect(underneath).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', underneath)
    }
  })

  it('saves the post and an item, and remixes it', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    const onSavedChange = vi.fn()
    const onWishlistChange = vi.fn()
    const onRemix = vi.fn()
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} onSavedChange={onSavedChange} onWishlistChange={onWishlistChange} onRemix={onRemix} />)

    const savePost = await screen.findByRole('button', { name: 'Lưu bài' })
    expect(savePost).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(savePost)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Đã lưu bài' })).toHaveAttribute('aria-pressed', 'true'))
    expect(kocApi.savePost).toHaveBeenCalledWith('post-1')
    expect(onSavedChange).toHaveBeenCalledWith('post-1', true)

    fireEvent.click(screen.getByRole('button', { name: 'Đã lưu bài' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu bài' })).toHaveAttribute('aria-pressed', 'false'))
    expect(kocApi.unsavePost).toHaveBeenCalledWith('post-1')

    const wish = screen.getByRole('button', { name: 'Lưu Áo sơ mi vào Muốn mua' })
    fireEvent.click(wish)
    await waitFor(() => expect(wish).toHaveAttribute('aria-pressed', 'true'))
    expect(kocApi.addWishlist).toHaveBeenCalledWith('p1', 'post-1')
    expect(onWishlistChange).toHaveBeenCalledWith('p1', true)
    fireEvent.click(wish)
    await waitFor(() => expect(wish).toHaveAttribute('aria-pressed', 'false'))
    expect(kocApi.removeWishlist).toHaveBeenCalledWith('p1')

    fireEvent.click(screen.getByRole('button', { name: 'Phối lại' }))
    expect(onRemix).toHaveBeenCalledWith(expect.objectContaining({ id: 'post-1' }))
  })

  it('shows an error when saving fails', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    vi.mocked(kocApi.savePost).mockRejectedValueOnce(new Error('Bài không còn hiển thị.'))
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu bài' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Bài không còn hiển thị.')
    expect(screen.getByRole('button', { name: 'Lưu bài' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('hides report, save and wishlist for the owner', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post({ isOwner: true }))
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} onRemix={() => {}} />)
    expect(await screen.findByText(/Đây là bài của bạn/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Lưu bài/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /vào Muốn mua/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tuỳ chọn khác/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Phối lại' })).toBeEnabled()
  })

  it('shows a friendly message when the post is gone', async () => {
    vi.mocked(kocApi.feedPost).mockRejectedValue(new KocApiError('Bài không còn hiển thị.', 404))
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} />)
    expect(await screen.findByText('Bài không còn hiển thị.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument()
  })

  it('closes with Escape and the close button', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    const onClose = vi.fn()
    render(<KocPostDetailDialog postId="post-1" onClose={onClose} />)
    await screen.findByRole('dialog', { name: 'Đi làm thứ Hai' })
    expect(screen.getByRole('button', { name: 'Đóng' })).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('reports a wrong item with a reason and a note', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    vi.mocked(kocApi.reportItem).mockResolvedValue({ reported: true, hidden: false })
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} />)
    const sheet = await openReport('Áo sơ mi')
    const send = within(sheet).getByRole('button', { name: 'Gửi báo cáo' })
    expect(send).toBeDisabled()
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Sai màu' }))
    fireEvent.change(within(sheet).getByLabelText(/Ghi chú thêm/), { target: { value: '  Ảnh áo xanh, sản phẩm màu đen  ' } })
    fireEvent.click(send)
    expect(await within(sheet).findByText('Cảm ơn bạn, Fitsy sẽ kiểm tra.')).toBeInTheDocument()
    expect(kocApi.reportItem).toHaveBeenCalledWith('post-1', 0, { reason: 'wrong-color', note: 'Ảnh áo xanh, sản phẩm màu đen' })

    fireEvent.click(within(sheet).getByRole('button', { name: 'Xong' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Báo sản phẩm không đúng' })).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác cho Áo sơ mi' }))
    expect(screen.getByRole('menuitem', { name: 'Bạn đã báo món này' })).toBeDisabled()
  })

  it('blocks notes over the limit and handles a duplicate report', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    vi.mocked(kocApi.reportItem).mockRejectedValue(new KocApiError('Bạn đã báo món này rồi.', 409))
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} />)
    const sheet = await openReport('Quần âu')
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Lý do khác' }))
    const note = within(sheet).getByLabelText(/Ghi chú thêm/)
    fireEvent.change(note, { target: { value: 'a'.repeat(301) } })
    expect(note).toHaveAttribute('aria-invalid', 'true')
    expect(within(sheet).getByRole('button', { name: 'Gửi báo cáo' })).toBeDisabled()
    fireEvent.change(note, { target: { value: '' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Gửi báo cáo' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Bạn đã báo món này rồi.')
    expect(kocApi.reportItem).toHaveBeenCalledWith('post-1', 1, { reason: 'other' })
  })

  it('tells the reporter when the post gets hidden for review', async () => {
    vi.mocked(kocApi.feedPost).mockResolvedValue(post())
    vi.mocked(kocApi.reportItem).mockResolvedValue({ reported: true, hidden: true })
    const onHidden = vi.fn()
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} onHidden={onHidden} onRemix={() => {}} />)
    const sheet = await openReport('Áo sơ mi')
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Sai thương hiệu' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Gửi báo cáo' }))
    await within(sheet).findByText('Cảm ơn bạn, Fitsy sẽ kiểm tra.')
    expect(onHidden).toHaveBeenCalledWith('post-1')
    expect(screen.getByText(/Bài tạm ẩn trong lúc chờ duyệt lại/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Phối lại' })).toBeDisabled()
  })

  it('locks the report form for an item already reported', async () => {
    const reported = post()
    reported.items[0] = { ...reported.items[0]!, reportedByMe: true }
    vi.mocked(kocApi.feedPost).mockResolvedValue(reported)
    render(<KocPostDetailDialog postId="post-1" onClose={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tuỳ chọn khác cho Áo sơ mi' }))
    expect(screen.getByRole('menuitem', { name: 'Bạn đã báo món này' })).toBeDisabled()
  })
})
