import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetFeatureFlags, setFeatureFlags } from '../../lib/features'
import { garmentApi } from '../../services/garment-api'
import type { Garment } from '../../types/fitting-room'
import { AddGarmentCard } from './AddGarmentCard'
import * as saver from './upload-garment/save-extracted'

const png = (name: string) => new File(['image'], name, { type: 'image/png' })

function Card({ remainingSlots = 10 }: { remainingSlots?: number }) {
  const [open, setOpen] = useState(false)
  return <AddGarmentCard open={open} onOpenChange={setOpen} activeCategory="shoes" remainingSlots={remainingSlots} extractLimit={5} />
}

describe('Khung "Thêm món"', () => {
  beforeEach(() => {
    setFeatureFlags({ ai_extract: true })
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
    vi.spyOn(garmentApi, 'checkDuplicate').mockResolvedValue([])
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); resetFeatureFlags() })

  it('nút + mở và đóng khung; tủ đầy thì khoá', () => {
    const page = render(<Card />)
    const toggle = screen.getByRole('button', { name: 'Thêm món' })
    expect(toggle).toHaveAttribute('data-guide', 'add-open')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('radio', { name: 'Giày' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Đóng khung thêm món' }))
    expect(screen.queryByRole('radiogroup')).toBeNull()
    page.unmount()
    render(<Card remainingSlots={0} />)
    expect(screen.getByRole('button', { name: 'Thêm món' })).toBeDisabled()
  })

  it('tắt tách đồ bằng AI thì không có "Thêm tất cả"', () => {
    setFeatureFlags({ ai_extract: false })
    render(<Card />)
    fireEvent.click(screen.getByRole('button', { name: 'Thêm món' }))
    expect(screen.queryByRole('radio', { name: 'Thêm tất cả' })).toBeNull()
  })

  it('"Thêm tất cả" chỉ có một ô ảnh, mang ảnh theo, kết quả hiện trong khung, thêm xong thì về ban đầu', async () => {
    vi.spyOn(garmentApi, 'startAiExtract').mockResolvedValue('job-1')
    vi.spyOn(garmentApi, 'waitAiExtract').mockResolvedValue({
      items: [
        { id: 'a', category: 'tops', name: 'Áo thun', description: '', studioImageUrl: '/a.png' },
        { id: 'b', category: 'bottoms', name: 'Quần jeans', description: '', studioImageUrl: '/b.png' },
      ],
      failed: [],
    } as unknown as Awaited<ReturnType<typeof garmentApi.waitAiExtract>>)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) })))
    vi.spyOn(saver, 'saveExtractedItems').mockImplementation(async (items) => ({
      saved: items.map((item) => ({ id: item.id, garment: { id: item.id, name: item.name, category: item.category } as Garment })),
      error: null,
    }))
    render(<Card />)
    fireEvent.click(screen.getByRole('button', { name: 'Thêm món' }))
    fireEvent.change(screen.getByLabelText('Tệp ảnh: Mặt trước'), { target: { files: [png('bo.png')] } })
    const all = screen.getByRole('radio', { name: 'Thêm tất cả' })
    expect(all).toHaveAccessibleDescription('Thêm tất cả các món đồ có trong ảnh')
    fireEvent.click(all)

    expect(await screen.findByAltText('Ảnh đã chọn, ảnh gốc')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mặt (trước|sau)/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))
    expect(await screen.findByAltText('Áo thun')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Thêm 2 món vào tủ' }))
    expect(await screen.findByRole('button', { name: 'Chọn ảnh: Mặt trước' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Đã thêm 2 món vào tủ đồ.'))
  })
})
