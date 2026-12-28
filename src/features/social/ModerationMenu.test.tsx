import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ModerationMenu } from './ModerationMenu'

describe('ModerationMenu', () => {
  it('báo cáo bài của người khác kèm lý do và id bài, chặn luôn nếu chọn', async () => {
    const act = vi.fn(async () => true)
    const onNotice = vi.fn()
    render(<ModerationMenu ownerId="u2" ownerName="Lan" me="u1" subject={{ kind: 'post', id: 'p9' }} act={act} onNotice={onNotice}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Báo cáo' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Spam hoặc quảng cáo' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chặn luôn Lan' }))
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }))
    await waitFor(() => expect(onNotice).toHaveBeenCalled())
    expect(act).toHaveBeenNthCalledWith(1, 'report', { targetId: 'u2', reason: '[Bài đăng p9] Spam hoặc quảng cáo', postId: 'p9' })
    expect(act).toHaveBeenNthCalledWith(2, 'block', { targetId: 'u2' })
  })

  it('chủ bài phải xác nhận trước khi xoá', async () => {
    const onDelete = vi.fn()
    render(<ModerationMenu ownerId="u1" ownerName="Tôi" me="u1" subject={{ kind: 'post', id: 'p1' }} act={vi.fn(async () => true)} onDelete={onDelete}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn khác' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xoá bài đăng' }))
    expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1))
  })

  it('nơi gọi đặt absolute thì không thêm relative, để nút "…" nằm ở góc thẻ', () => {
    const { container, unmount } = render(<ModerationMenu ownerId="u2" ownerName="Lan" me="u1" subject={{ kind: 'poll', id: 'q1' }} act={vi.fn(async () => true)} className="absolute right-2.5 top-2"/>)
    expect((container.firstChild as HTMLElement).className).toBe('absolute right-2.5 top-2')
    unmount()
    const { container: plain } = render(<ModerationMenu ownerId="u2" ownerName="Lan" me="u1" subject={{ kind: 'poll', id: 'q1' }} act={vi.fn(async () => true)} className="-mr-2 shrink-0"/>)
    expect((plain.firstChild as HTMLElement).className).toBe('relative -mr-2 shrink-0')
  })
})
