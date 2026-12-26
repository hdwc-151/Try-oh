import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { garmentApi } from '../../services/garment-api'
import type { Garment } from '../../types/fitting-room'
import { SingleGarmentForm } from './SingleGarmentForm'

vi.mock('../../lib/garment-normalizer', () => ({ normalizeBlob: vi.fn(async (blob: Blob) => ({ item: blob })) }))
vi.mock('../../services/background-removal', async (original) => ({
  ...(await original<typeof import('../../services/background-removal')>()),
  removeImageBackground: vi.fn(async () => new Blob(['cut'], { type: 'image/png' })),
}))

const png = (name: string) => new File(['image'], name, { type: 'image/png' })

describe('SingleGarmentForm', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('mở ra có Loại đồ theo nhóm đang xem, hai ô Trước/Sau và nút Thêm; đổi nhóm thì loại đổi theo', () => {
    const props = { onAddAll: vi.fn(), onSaved: vi.fn() }
    const { container, rerender } = render(<SingleGarmentForm defaultCategory="bottoms" {...props} />)
    expect(screen.getByRole('radio', { name: 'Quần' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Chọn ảnh: Mặt trước' })).toHaveAttribute('data-guide', 'add-photo')
    expect(screen.getByRole('button', { name: 'Chọn ảnh: Mặt sau' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Thêm' })).toBeDisabled()
    expect(container.querySelector('[data-guide="add-category"]')).toBeNull()
    rerender(<SingleGarmentForm defaultCategory="shoes" {...props} />)
    expect(screen.getByRole('radio', { name: 'Giày' })).toHaveAttribute('aria-checked', 'true')
  })

  it('tách xong thì ảnh hiện ngay trong ô, thêm vào tủ thì khung về ban đầu', async () => {
    vi.spyOn(garmentApi, 'checkDuplicate').mockResolvedValue([])
    vi.spyOn(garmentApi, 'startAiExtract').mockResolvedValue('job-1')
    vi.spyOn(garmentApi, 'waitAiExtract').mockResolvedValue({
      items: [{ id: 'i1', category: 'tops', name: 'Áo thun trắng', description: '', studioImageUrl: '/uploads/a.png' }],
      failed: [],
    } as unknown as Awaited<ReturnType<typeof garmentApi.waitAiExtract>>)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['studio'], { type: 'image/png' }) })))
    const garment = { id: 'g1', name: 'Áo thun trắng', category: 'tops' } as Garment
    const create = vi.spyOn(garmentApi, 'create').mockResolvedValue(garment)
    const onSaved = vi.fn()
    const { container } = render(<SingleGarmentForm defaultCategory="tops" onAddAll={vi.fn()} onSaved={onSaved} />)

    fireEvent.change(screen.getByLabelText('Tệp ảnh: Mặt trước'), { target: { files: [png('a.png')] } })
    expect(await screen.findByAltText('Mặt trước, ảnh gốc')).toBeInTheDocument()
    expect(container.querySelector('[data-guide="add-category"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))
    expect(await screen.findByAltText('Mặt trước, đã tách nền')).toBeInTheDocument()
    // Bấm vào ảnh vừa tách là phóng to.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Phóng to: Mặt trước' })).toBeEnabled())
    fireEvent.click(screen.getByAltText('Mặt trước, đã tách nền'))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByLabelText('Tên món đồ')).toHaveValue('Áo thun trắng')

    fireEvent.click(await screen.findByRole('button', { name: 'Thêm vào tủ' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(garment))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Áo thun trắng', category: 'tops' }))
    expect(await screen.findByRole('button', { name: 'Chọn ảnh: Mặt trước' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Thêm' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm “Áo thun trắng” vào tủ đồ.')
  })

  it('thả hay dán ảnh chỉ giữ một ảnh mặt trước, ảnh sau thay ảnh trước, không có hàng chờ', () => {
    render(<SingleGarmentForm defaultCategory="tops" onAddAll={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByLabelText('Tệp ảnh: Mặt trước')).not.toHaveAttribute('multiple')
    fireEvent.drop(screen.getByRole('button', { name: 'Chọn ảnh: Mặt trước' }), { dataTransfer: { files: [png('a.png'), png('b.png')] } })
    expect(screen.getByAltText('Mặt trước, ảnh gốc')).toBeInTheDocument()
    fireEvent.paste(window, { clipboardData: { files: [png('c.png')] } })
    expect(screen.getAllByAltText(/ảnh gốc/)).toHaveLength(1)
    expect(screen.queryByText(/ảnh chờ/)).toBeNull()
  })
})
