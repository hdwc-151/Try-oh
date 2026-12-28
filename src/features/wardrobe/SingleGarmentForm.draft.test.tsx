import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhotoDraft } from './upload-garment/photo-drafts'

const stored = new Map<string, PhotoDraft>()
vi.mock('./upload-garment/photo-drafts', () => ({
  readPhotoDraft: vi.fn(async (key: string) => stored.get(key) ?? null),
  writePhotoDraft: vi.fn(async (key: string, draft: PhotoDraft) => { stored.set(key, draft) }),
}))

const { SingleGarmentForm } = await import('./SingleGarmentForm')

describe('SingleGarmentForm draft', () => {
  beforeEach(() => {
    stored.clear()
    vi.stubGlobal('indexedDB', {})
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview' }
      static revokeObjectURL() {}
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  const props = { userId: 'u1', onAddAll: vi.fn(), onSaved: vi.fn() }
  const front = new File(['front'], 'front.png', { type: 'image/png' })
  const key = JSON.stringify(['u1', 'upload-form'])
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })

  it('ảnh mới chọn, chưa tách nền: đóng khung rồi mở lại thì khung trống', async () => {
    const first = render(<SingleGarmentForm defaultCategory="tops" {...props} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Chọn ảnh: Mặt trước' })).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Tệp ảnh: Mặt trước'), { target: { files: [front] } })
    await settle()
    first.unmount()
    await settle()
    expect(stored.get(key)?.front ?? null).toBeNull()
    // Bản nháp cũ còn sót trên máy cũng không được mở lại.
    stored.set(key, { front, back: null })
    render(<SingleGarmentForm defaultCategory="tops" {...props} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Chọn ảnh: Mặt trước' })).toBeEnabled())
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('món đã tách nền thì mở lại vẫn còn, tới khi người dùng thêm vào tủ', async () => {
    const processed = new Blob(['cut'], { type: 'image/png' })
    stored.set(key, { front, back: null, form: {
      name: 'Áo khoác da', category: 'outerwear', frontProcessed: processed, backProcessed: null,
      isFluxRegenerated: true, aiAttributes: null, aiNames: null, extracted: [],
    } })
    render(<SingleGarmentForm defaultCategory="bottoms" {...props} />)
    await waitFor(() => expect(screen.getByLabelText('Tên món đồ')).toHaveValue('Áo khoác da'))
    expect(screen.getByRole('radio', { name: 'Áo khoác' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Thêm vào tủ' })).toBeEnabled()
    await settle()
    expect(stored.get(key)?.form?.frontProcessed).toBe(processed)
  })
})
