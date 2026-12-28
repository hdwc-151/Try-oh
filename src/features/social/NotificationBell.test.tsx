import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { socialApi } from '../../services/social-api'
import { NotificationBell } from './NotificationBell'

vi.mock('../../services/social-api', () => {
  const snapshot = vi.fn()
  return {
    socialApi: {
      snapshot,
      notifications: vi.fn(async () => (await snapshot()).notifications),
      updateNotifications: vi.fn(),
    },
  }
})

const snapshot = {
  me: { id: 'me', name: 'An', username: 'an', avatar: '🌿', birthDate: null, inviteCode: 'code', invitePolicy: 'known' as const, defaultVisibility: 'private' as const, profileVisibility: 'friends' as const },
  friends: [], incoming: [], outgoing: [], groups: [], polls: [], blocked: [], policies: [], posts: [], creatorFeed: [], creators: [], followingIds: [], followerCount: 0, following: [],
  notifications: [
    { id: 'new', kind: 'request' as const, text: 'Bình gửi lời mời kết bạn', targetId: 'request', read: false, createdAt: 1_700_000_000_000 },
    { id: 'read', kind: 'poll' as const, text: 'Lan muốn xin ý kiến bạn', targetId: 'poll', read: true, createdAt: 1_700_000_100_000 },
  ],
}

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.mocked(socialApi.snapshot).mockResolvedValue(snapshot)
    vi.mocked(socialApi.updateNotifications).mockResolvedValue(undefined)
  })

  it('opens a list below the bell and closes on outside click', async () => {
    render(<NotificationBell />)
    const bell = await screen.findByRole('button', { name: 'Thông báo, 1 chưa đọc' })
    fireEvent.click(bell)
    expect(await screen.findByRole('dialog', { name: 'Danh sách thông báo' })).toBeInTheDocument()
    expect(screen.getByText('Bình gửi lời mời kết bạn')).toBeInTheDocument()
    expect(screen.getByText('Lan muốn xin ý kiến bạn')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog', { name: 'Danh sách thông báo' })).not.toBeInTheDocument()
  })

  it('labels KOC review notifications and opens the right page', async () => {
    // Mở trang khác trong app bằng history (không tải lại trang), rồi báo cho App qua popstate.
    const pushState = vi.spyOn(window.history, 'pushState')
    const popstate = vi.fn()
    window.addEventListener('popstate', popstate)
    try {
      vi.mocked(socialApi.snapshot).mockResolvedValue({
        ...snapshot,
        notifications: [
          { id: 'post-ok', kind: 'koc-post-approved' as const, text: 'Bài đăng KOC của bạn đã được duyệt.', targetId: 'post-1', read: false, createdAt: 1_700_000_200_000 },
          { id: 'post-no', kind: 'koc-post-rejected' as const, text: 'Bài đăng KOC của bạn bị từ chối. Xem lý do trong KOC Studio.', targetId: 'post-2', read: true, createdAt: 1_700_000_300_000 },
          { id: 'post-hidden', kind: 'koc-post-report-hidden' as const, text: 'Bài đăng KOC của bạn tạm ẩn vì nhiều người báo sai sản phẩm. Bài đang chờ duyệt lại.', targetId: 'post-3', read: true, createdAt: 1_700_000_350_000 },
          { id: 'product-ok', kind: 'product-approved' as const, text: 'Sản phẩm bạn đề xuất đã được duyệt.', targetId: 'product-1', read: true, createdAt: 1_700_000_400_000 },
          { id: 'product-no', kind: 'product-rejected' as const, text: 'Sản phẩm bạn đề xuất bị từ chối.', targetId: 'product-2', read: true, createdAt: 1_700_000_500_000 },
        ],
      })
      render(<NotificationBell />)
      fireEvent.click(await screen.findByRole('button', { name: 'Thông báo, 1 chưa đọc' }))
      await screen.findByRole('dialog', { name: 'Danh sách thông báo' })
      expect(screen.getAllByText('Bài KOC')).toHaveLength(3)
      expect(screen.getAllByText('Sản phẩm')).toHaveLength(2)

      const openItem = async (text: string | RegExp) => {
        if (!screen.queryByRole('dialog', { name: 'Danh sách thông báo' })) {
          fireEvent.click(screen.getByRole('button', { name: /^Thông báo/ }))
          await screen.findByRole('dialog', { name: 'Danh sách thông báo' })
        }
        fireEvent.click(screen.getByText(text))
      }
      const navigatedTo = (href: string) => expect(pushState).toHaveBeenCalledWith(null, '', href)

      await openItem('Bài đăng KOC của bạn đã được duyệt.')
      await waitFor(() => navigatedTo('/koc?post=post-1'))
      expect(socialApi.updateNotifications).toHaveBeenCalledWith('notification-read', 'post-ok')
      expect(popstate).toHaveBeenCalled()

      window.history.replaceState(null, '', '/')
      await openItem(/tạm ẩn vì nhiều người báo sai sản phẩm/)
      await waitFor(() => navigatedTo('/koc?post=post-3'))

      window.history.replaceState(null, '', '/')
      await openItem('Sản phẩm bạn đề xuất bị từ chối.')
      await waitFor(() => navigatedTo('/cua-hang'))
    } finally {
      window.removeEventListener('popstate', popstate)
      pushState.mockRestore()
      window.history.replaceState(null, '', '/')
    }
  })

  it('marks every notification as read from the dropdown', async () => {
    render(<NotificationBell />)
    fireEvent.click(await screen.findByRole('button', { name: 'Thông báo, 1 chưa đọc' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Đã đọc hết' }))
    await waitFor(() => expect(socialApi.updateNotifications).toHaveBeenCalledWith('notification-read'))
    expect(screen.getByText('0 thông báo chưa đọc')).toBeInTheDocument()
  })
})
