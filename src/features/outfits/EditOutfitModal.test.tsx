import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { EditOutfitModal } from './EditOutfitModal'

const outfit = { id: 'outfit-1', frontImageUrl: '/uploads/f.webp', backImageUrl: null, garmentIds: [], createdAt: '2026-12-01T00:00:00.000Z' }

const renderModal = (props: { currentVisibility?: 'private' | 'friends' | 'groups'; pollCount?: number; onSave?: () => Promise<void> } = {}) => {
  const onSave = vi.fn(props.onSave ?? (async () => {}))
  render(
    <EditOutfitModal
      outfit={outfit}
      defaultTitle="Bộ thử 1"
      currentVisibility={props.currentVisibility ?? 'friends'}
      currentGroupIds={[]}
      groups={[]}
      onClose={() => {}}
      onSave={onSave}
      onRemoveAngle={() => {}}
      onDeleteOutfit={() => {}}
      pollCount={props.pollCount}
    />,
  )
  return onSave
}

describe('EditOutfitModal', () => {
  it('warns that polls using the outfit are removed before making it private', async () => {
    const onSave = renderModal({ pollCount: 2 })
    fireEvent.change(screen.getByLabelText('Ai được xem?'), { target: { value: 'private' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    const dialog = await screen.findByRole('dialog', { name: 'Chuyển bộ đồ sang "Chỉ mình tôi"?' })
    expect(dialog).toHaveTextContent('2 bình chọn của bạn đang dùng bộ đồ này sẽ bị xoá cùng các lượt chọn.')
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn lưu' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('outfit-1', { title: null, visibility: 'private', visibilityChosen: true, groupIds: [] }))
  })

  it('saves without asking when no poll uses the outfit', async () => {
    const onSave = renderModal({ pollCount: 0 })
    fireEvent.change(screen.getByLabelText('Ai được xem?'), { target: { value: 'private' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog', { name: 'Chuyển bộ đồ sang "Chỉ mình tôi"?' })).not.toBeInTheDocument()
  })

  it('marks an explicit choice even when it equals the current visibility', async () => {
    const onSave = renderModal({ currentVisibility: 'private' })
    const select = screen.getByLabelText('Ai được xem?')
    fireEvent.change(select, { target: { value: 'friends' } })
    fireEvent.change(select, { target: { value: 'private' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('outfit-1', { title: null, visibility: 'private', visibilityChosen: true, groupIds: [] }))
  })
})
