import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UploadGarmentModal } from './UploadGarmentModal'

describe('UploadGarmentModal', () => {
  it('uses the selected wardrobe tab as the category without asking again', () => {
    render(
      <UploadGarmentModal
        open
        defaultCategory="bottoms"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Thêm quần' })).toBeInTheDocument()
    expect(screen.getByLabelText('Tên quần')).toHaveAttribute('placeholder', 'Ví dụ: Quần jeans xanh')
    expect(screen.getByRole('button', { name: 'Lưu quần' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tách nền' })).toBeInTheDocument()
    expect(screen.queryByText(/AI & FLUX/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Kiểm tra hình ảnh/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Xem trước & Tái tạo/i)).not.toBeInTheDocument()
    expect(screen.getByText('Trước · Gốc')).toBeInTheDocument()
    expect(screen.getByText('Trước · Đã tách')).toBeInTheDocument()
    expect(screen.getByText('Sau · Gốc')).toBeInTheDocument()
    expect(screen.getByText('Sau · Đã tách')).toBeInTheDocument()
    expect(screen.queryByText('Loại đồ')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Áo' })).not.toBeInTheDocument()
    // Không còn các checkbox tách set thủ công
    expect(screen.queryByLabelText(/Tách cả set/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Tách phụ kiện/i)).not.toBeInTheDocument()
  })

  it('dùng một vùng cuộn trên mobile và tách vùng cuộn trên desktop', () => {
    const { container } = render(
      <UploadGarmentModal
        open
        defaultCategory="tops"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )

    const content = container.querySelector('.lg\\:grid-cols-\\[330px_minmax\\(0\\,1fr\\)\\]')
    expect(content).toHaveClass('overflow-y-auto', 'lg:overflow-hidden')

    // Mobile để nội dung chảy tự nhiên; desktop mới khóa cột form.
    const leftCol = container.querySelector('.lg\\:grid-cols-\\[330px_minmax\\(0\\,1fr\\)\\] > div:first-child')
    expect(leftCol).toHaveClass('overflow-visible', 'lg:overflow-hidden')

    // Mobile dùng vùng cuộn chung; desktop cho phép riêng cột ảnh cuộn.
    const rightCol = container.querySelector('.lg\\:grid-cols-\\[330px_minmax\\(0\\,1fr\\)\\] > div:last-child')
    expect(rightCol).toHaveClass('overflow-visible', 'lg:overflow-y-auto')
  })

  it('accepts a scoped paste and a file drop, queues valid photos, and advances without submitting', () => {
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
    const onSaved = vi.fn()
    const page = render(<UploadGarmentModal open defaultCategory="tops" onClose={vi.fn()} onSaved={onSaved} />)
    try {
      const png = (name: string) => new File(['image'], name, { type: 'image/png' })
      fireEvent.paste(screen.getByRole('button', { name: 'Chọn nhiều ảnh' }), {
        clipboardData: { files: [png('a.png')] },
      })
      expect(screen.getByText('a.png')).toBeInTheDocument()
      fireEvent.drop(screen.getByRole('region', { name: 'Thêm nhiều ảnh' }), {
        dataTransfer: { files: [png('b.png'), png('c.png'), png('d.png'), png('e.png'), png('f.png'),
          new File(['wrong'], 'bad.gif', { type: 'image/gif' })] },
      })
      expect(screen.getByRole('status')).toHaveTextContent('Đã bỏ qua 1 ảnh.')
      expect(screen.getByRole('status')).toHaveTextContent('Mỗi lượt giữ tối đa 5 ảnh.')
      expect(screen.getByText('4 ảnh chờ. Tiếp theo là b.png.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua ảnh hiện tại' }))
      expect(screen.getByText('b.png')).toBeInTheDocument()
      expect(screen.getByText('3 ảnh chờ. Tiếp theo là c.png.')).toBeInTheDocument()
      expect(onSaved).not.toHaveBeenCalled()
    } finally {
      page.unmount()
      vi.unstubAllGlobals()
    }
  })
})
