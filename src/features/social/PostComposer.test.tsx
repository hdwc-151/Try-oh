import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SocialSnapshot } from '../../../server/social/types'
import { tryOnApi } from '../../services/try-on-api'
import { outfitPhotoFile } from './outfit-photo-file'
import { PostComposer } from './PostComposer'
import { startPublishing } from './publish-queue'

vi.mock('./publish-queue', () => ({ startPublishing: vi.fn() }))
vi.mock('./outfit-photo-file', () => ({ outfitPhotoFile: vi.fn() }))

const data = { me: { id: 'me', defaultVisibility: 'private' }, friends: [], groups: [] } as unknown as SocialSnapshot
const saved = (id: string) => ({ id, title: `Bộ ${id}`, frontImageUrl: `/uploads/${id}.webp`, backImageUrl: null, garmentIds: [], createdAt: '2026-12-01T00:00:00.000Z' })
const photo = (name: string) => new File(['x'], name, { type: 'image/webp' })
const openSaved = async () => fireEvent.click(await screen.findByRole('button', { name: 'Chọn từ bộ đã lưu' }))

describe('PostComposer - chọn từ bộ đã lưu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn((file: Blob) => 'blob:' + (file as File).name)
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(tryOnApi, 'listOutfits').mockResolvedValue([saved('a'), saved('b')])
    vi.mocked(outfitPhotoFile).mockImplementation(async (outfit) => photo(`${outfit.id}.webp`))
  })

  const pick = (title: string) => fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(title) }))

  it('dùng ảnh bộ đã lưu để đăng', async () => {
    const onQueued = vi.fn()
    render(<PostComposer data={data} allowSavedOutfits onQueued={onQueued} onCancel={vi.fn()} />)
    await openSaved()
    await screen.findByText('Dùng ảnh này')
    pick('Bộ a')
    fireEvent.click(screen.getByRole('button', { name: 'Dùng ảnh này' }))
    expect(await screen.findByAltText('Ảnh outfit 1')).toHaveAttribute('src', 'blob:a.webp')
    expect(screen.queryByText('Dùng ảnh này')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Đăng outfit' }))
    const content = vi.mocked(startPublishing).mock.calls[0]![1] as { files: File[] }
    expect(content.files.map((file) => file.name)).toEqual(['a.webp'])
    expect(onQueued).toHaveBeenCalled()
  })

  it('đã có 2 ảnh thì chỉ chọn thêm được 1 bộ', async () => {
    const { container } = render(<PostComposer data={data} allowSavedOutfits onQueued={vi.fn()} onCancel={vi.fn()} />)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [photo('1.webp'), photo('2.webp')] } })
    await openSaved()
    await screen.findByText('Dùng ảnh này')
    pick('Bộ a')
    expect(screen.getByRole('checkbox', { name: 'Bộ b' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Dùng ảnh này' }))
    expect(await screen.findByAltText('Ảnh outfit 3')).toHaveAttribute('src', 'blob:a.webp')
    expect(outfitPhotoFile).toHaveBeenCalledTimes(1)
  })

  it('chưa có bộ nào thì báo rõ', async () => {
    vi.spyOn(tryOnApi, 'listOutfits').mockResolvedValue([])
    render(<PostComposer data={data} allowSavedOutfits onQueued={vi.fn()} onCancel={vi.fn()} />)
    await openSaved()
    expect(await screen.findByText('Bạn chưa có bộ đồ nào được lưu.')).toBeInTheDocument()
  })

  it('lấy ảnh lỗi thì giữ nguyên ảnh đã chọn', async () => {
    vi.mocked(outfitPhotoFile).mockRejectedValue(new Error('offline'))
    const { container } = render(<PostComposer data={data} allowSavedOutfits onQueued={vi.fn()} onCancel={vi.fn()} />)
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [photo('1.webp')] } })
    await openSaved()
    await screen.findByText('Dùng ảnh này')
    pick('Bộ a')
    fireEvent.click(screen.getByRole('button', { name: 'Dùng ảnh này' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Chưa lấy được ảnh bộ đồ. Vui lòng thử lại.'))
    expect(screen.getByAltText('Ảnh outfit 1')).toBeInTheDocument()
    expect(outfitPhotoFile).toHaveBeenCalledTimes(1)
  })
})
