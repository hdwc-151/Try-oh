import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Garment } from '../../types/fitting-room'
import { OutfitGarmentList } from './OutfitGarmentList'

const garment = (id: string, name: string, category: Garment['category']): Garment => ({
  id, name, category, frontOriginalUrl: `/mock/${id}.jpg`, frontProcessedUrl: `/mock/${id}.png`, backOriginalUrl: null, backProcessedUrl: null, createdAt: '2026-01-01',
})

describe('OutfitGarmentList', () => {
  it('liệt kê tên và ảnh từng món đã phối, theo thứ tự trên xuống', () => {
    render(<OutfitGarmentList garmentIds={['shoe', 'top']} garments={[garment('top', 'Áo sơ mi trắng', 'tops'), garment('shoe', 'Giày loafer nâu', 'shoes')]} />)
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual(['Áo sơ mi trắng', 'Giày loafer nâu'])
    expect(screen.getByRole('img', { name: 'Áo sơ mi trắng' })).toBeInTheDocument()
  })

  it('báo số món đã xoá khỏi tủ', () => {
    render(<OutfitGarmentList garmentIds={['top', 'gone']} garments={[garment('top', 'Áo sơ mi trắng', 'tops')]} />)
    expect(screen.getByText('1 món đã xoá khỏi tủ')).toBeInTheDocument()
  })

  it('không có id nào thì không hiện gì', () => {
    const { container } = render(<OutfitGarmentList garmentIds={[]} garments={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('tủ đồ chưa tải xong thì không báo nhầm là món đã xoá', () => {
    const { container } = render(<OutfitGarmentList garmentIds={['top', 'shoe']} garments={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('hiện món từ bài KOC kèm nhãn, kể cả khi bộ đồ không có món trong tủ', () => {
    render(<OutfitGarmentList garmentIds={[]} garments={[]} kocItems={[{ postId: 'post-1', position: 0, productId: 'p-0', label: 'Áo len kem', title: 'Áo len dệt kim', imageUrl: 'https://cf.shopee.vn/file/0', category: 'tops' }]} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('Áo len kemTừ bài KOC')
    expect(screen.getByRole('img', { name: 'Áo len kem' })).toBeInTheDocument()
  })
})
