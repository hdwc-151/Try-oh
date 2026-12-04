import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { OutfitExtractModal } from './OutfitExtractModal'
import { garmentApi, GarmentRequestError } from '../../services/garment-api'
import type { Garment } from '../../types/fitting-room'

describe('Extracting multiple outfit photos', () => {
  it('uses one request per photo, retains a rejected photo, and shows separate saved pieces', async () => {
    const photo = (name: string) => new File(['bytes'], name, { type: 'image/png' })
    const garment = (id: string, name: string, category: Garment['category']): Garment => ({
      id, name, category, frontOriginalUrl: '/uploads/' + id,
      frontProcessedUrl: '/uploads/' + id, backOriginalUrl: null, backProcessedUrl: null, createdAt: '2026-12-03',
    })
    const extract = vi.spyOn(garmentApi, 'aiExtract')
      .mockRejectedValueOnce(new GarmentRequestError('Bad photo', 422))
      .mockResolvedValueOnce({ items: [], garments: [garment('outer', 'Áo khoác xanh', 'outerwear'), garment('inner', 'Áo sơ mi trắng', 'tops')] })
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:photo-preview' }
      static revokeObjectURL() {}
    })
    const view = render(<OutfitExtractModal onClose={vi.fn()} remainingSlots={5} userId="account-1" />)
    try {
      const dialog = screen.getByRole('dialog')
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { files: [photo('bad.png')] } })
      fireEvent(dialog, event)
      fireEvent.drop(within(dialog).getByRole('region', { name: 'Thêm nhiều ảnh' }), {
        dataTransfer: { files: [photo('outfit.png')] },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Tách các ảnh chờ' }))
      expect(await screen.findByRole('img', { name: 'Áo khoác xanh' })).toBeInTheDocument()
      expect(await screen.findByRole('img', { name: 'Áo sơ mi trắng' })).toBeInTheDocument()
      await waitFor(() => expect(extract).toHaveBeenCalledTimes(2))
      expect(extract.mock.calls.map(call => call[0].name)).toEqual(['bad.png', 'outfit.png'])
      expect(extract.mock.calls[1]?.[2]).toMatchObject({ output: 'crop', persist: true, expectedUserId: 'account-1' })
      expect(screen.getByText('bad.png', { exact: true })).toBeInTheDocument()
    } finally {
      view.unmount()
      vi.unstubAllGlobals()
      extract.mockRestore()
    }
  })
})
