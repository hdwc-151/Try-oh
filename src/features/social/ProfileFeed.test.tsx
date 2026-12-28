import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SocialPerson, SocialPoll, SocialPost } from '../../../server/social/types'
import { ProfileFeed } from './ProfileFeed'

const me: SocialPerson = { id: 'u1', username: 'toi', name: 'Tôi', avatar: '' }
const lan: SocialPerson = { id: 'u2', username: 'lan', name: 'Lan', avatar: '' }
const poll = (owner: SocialPerson): SocialPoll => ({
  id: 'poll-1', owner, title: 'Chọn bộ nào?', createdAt: 1, expiresAt: Date.now() + 3_600_000, closed: false,
  outfits: [], recipients: [], votes: [], myVote: null, winnerId: null,
})
const post = (owner: SocialPerson) => ({ id: 'post-1', owner, caption: 'Bộ mới', imageUrls: ['/uploads/a.webp'], visibility: 'friends', createdAt: 1 }) as unknown as SocialPost

describe('ProfileFeed menu "…"', () => {
  it('chủ bài: kết thúc bình chọn, sao chép liên kết và xoá có xác nhận', async () => {
    const act = vi.fn(async () => true)
    render(<ProfileFeed polls={[poll(me)]} posts={[]} onZoom={vi.fn()} actions={{ me: me.id, act }}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác' }))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Sao chép liên kết', 'Kết thúc bình chọn', 'Xoá bình chọn'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Kết thúc bình chọn' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith('poll-close', { id: 'poll-1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xoá bình chọn' }))
    expect(act).not.toHaveBeenCalledWith('poll-delete', expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith('poll-delete', { id: 'poll-1' }))
  })

  it('bài của người khác chỉ có báo cáo và chặn; bài ảnh của mình có xoá', () => {
    const { unmount } = render(<ProfileFeed polls={[]} posts={[post(lan)]} onZoom={vi.fn()} actions={{ me: me.id, act: vi.fn(async () => true) }}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác' }))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Báo cáo', 'Chặn Lan'])
    unmount()
    render(<ProfileFeed polls={[]} posts={[post(me)]} onZoom={vi.fn()} actions={{ me: me.id, act: vi.fn(async () => true) }}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác' }))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Xoá bài đăng'])
  })
})
