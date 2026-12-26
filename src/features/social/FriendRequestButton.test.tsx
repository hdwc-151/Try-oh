import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FriendRequestButton } from './FriendRequestButton'

describe('FriendRequestButton', () => {
  it('asks before sending and sends sharePast15d=false by default', () => {
    const onConfirm = vi.fn()
    render(<FriendRequestButton className="" confirmLabel="Gửi lời mời" onConfirm={onConfirm}>Kết bạn</FriendRequestButton>)
    fireEvent.click(screen.getByRole('button', { name: 'Kết bạn' }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi lời mời' }))
    expect(onConfirm).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sends sharePast15d=true when ticked for this request only', () => {
    const onConfirm = vi.fn()
    render(<FriendRequestButton className="" confirmLabel="Chấp nhận" onConfirm={onConfirm}>Chấp nhận lời mời</FriendRequestButton>)
    fireEvent.click(screen.getByRole('button', { name: 'Chấp nhận lời mời' }))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Chấp nhận' }))
    expect(onConfirm).toHaveBeenCalledWith(true)
    // Mở lại thì ô chọn về mặc định (không giữ như cài đặt chung).
    fireEvent.click(screen.getByRole('button', { name: 'Chấp nhận lời mời' }))
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('closes with Escape without sending', () => {
    const onConfirm = vi.fn()
    render(<FriendRequestButton className="" confirmLabel="Gửi lời mời" onConfirm={onConfirm}>Kết bạn</FriendRequestButton>)
    fireEvent.click(screen.getByRole('button', { name: 'Kết bạn' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
